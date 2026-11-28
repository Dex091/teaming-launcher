import fsp from 'node:fs/promises'
import path from 'node:path'
import AdmZip from 'adm-zip'
import { fetchJson, download, downloadAll, fileReady } from './net.js'
import { rulesAllow, OS_NAME } from './rules.js'
import { resolveVersion } from './versions.js'
import { t } from '../../shared/i18n/index.js'

const RESOURCES = 'https://resources.download.minecraft.net'

function mavenPath(name) {
  const [group, artifact, version, classifier] = name.split(':')
  const file = `${artifact}-${version}${classifier ? '-' + classifier : ''}.jar`
  return `${group.replace(/\./g, '/')}/${artifact}/${version}/${file}`
}

/** Ставит всё, что нужно версии: jar, библиотеки, нативы, ассеты. */
export async function installVersion(dirs, id, onProgress) {
  onProgress({ stage: 'meta', text: t("Читаю данные версии {0}", [id]) })
  const v = await resolveVersion(dirs, id)

  const tasks = []
  const classpath = []
  const natives = []
  const seen = new Set()

  // Библиотеки
  for (const lib of v.libraries || []) {
    if (!rulesAllow(lib.rules)) continue
    const key = lib.name.split(':').slice(0, 2).join(':') + ':' + (lib.name.split(':')[3] || '')
    const art = lib.downloads?.artifact
    if (art?.url) {
      const p = path.join(dirs.libraries, art.path || mavenPath(lib.name))
      tasks.push({ url: art.url, path: p, sha1: art.sha1, size: art.size })
      if (!seen.has(key)) classpath.push(p)
      seen.add(key)
    } else if (art && !art.url) {
      // Forge: библиотека без ссылки — её сгенерировал установщик Forge, просто подключаем
      const p = path.join(dirs.libraries, art.path || mavenPath(lib.name))
      if (!seen.has(key) && (await fileReady(p))) classpath.push(p)
      seen.add(key)
    } else if (!lib.downloads && !lib.natives) {
      const rel = mavenPath(lib.name)
      const base = (lib.url || 'https://libraries.minecraft.net/').replace(/\/?$/, '/')
      const p = path.join(dirs.libraries, rel)
      tasks.push({ url: base + rel, path: p, sha1: lib.sha1, size: lib.size })
      if (!seen.has(key)) classpath.push(p)
      seen.add(key)
    }
    // Старый формат нативов (до 1.19)
    if (lib.natives?.[OS_NAME]) {
      const cls = lib.natives[OS_NAME].replace('${arch}', process.arch === 'ia32' ? '32' : '64')
      const n = lib.downloads?.classifiers?.[cls]
      if (n) {
        const p = path.join(dirs.libraries, n.path)
        tasks.push({ url: n.url, path: p, sha1: n.sha1, size: n.size })
        natives.push({ path: p, exclude: lib.extract?.exclude || [] })
      }
    }
  }

  // Клиент. Как в официальном лаунчере: jar лежит в папке самой версии под её id —
  // Forge по этому имени исключает ванильный jar из module path (иначе конфликт модулей).
  const jarPath = path.join(dirs.versions, v.id, v.id + '.jar')
  const client = v.downloads?.client
  if (client) tasks.push({ url: client.url, path: jarPath, sha1: client.sha1, size: client.size })
  classpath.push(jarPath)

  // Индекс ассетов
  const ai = v.assetIndex
  const indexPath = path.join(dirs.assets, 'indexes', ai.id + '.json')
  if (!(await fileReady(indexPath, ai.size))) await download(ai.url, indexPath, { sha1: ai.sha1 })
  const index = JSON.parse(await fsp.readFile(indexPath, 'utf8'))
  for (const obj of Object.values(index.objects)) {
    const h = obj.hash
    tasks.push({
      url: `${RESOURCES}/${h.slice(0, 2)}/${h}`,
      path: path.join(dirs.assets, 'objects', h.slice(0, 2), h),
      sha1: h,
      size: obj.size
    })
  }

  // Конфиг логирования
  let logConfig = null
  const lf = v.logging?.client?.file
  if (lf) {
    logConfig = path.join(dirs.assets, 'log_configs', lf.id)
    tasks.push({ url: lf.url, path: logConfig, sha1: lf.sha1, size: lf.size })
  }

  onProgress({ stage: 'files', text: t("Проверяю файлы игры") })
  await downloadAll(tasks, (p) =>
    onProgress({ stage: 'files', text: t("Загрузка файлов игры · {0}/{1}", [p.done, p.total]), ...p })
  )

  // Распаковка нативов
  const nativesDir = path.join(dirs.versions, v.id, 'natives')
  if (natives.length) {
    onProgress({ stage: 'natives', text: t("Распаковываю нативные библиотеки") })
    await fsp.rm(nativesDir, { recursive: true, force: true })
    await fsp.mkdir(nativesDir, { recursive: true })
    for (const n of natives) {
      const zip = new AdmZip(n.path)
      for (const e of zip.getEntries()) {
        if (e.isDirectory) continue
        if (n.exclude.some((x) => e.entryName.startsWith(x)) || e.entryName.startsWith('META-INF')) continue
        zip.extractEntryTo(e, nativesDir, true, true)
      }
    }
  }

  // Старые версии: виртуальные ассеты
  let gameAssets = path.join(dirs.assets, 'virtual', ai.id)
  if (index.virtual || index.map_to_resources) {
    onProgress({ stage: 'assets', text: t("Готовлю ресурсы старой версии") })
    const target = index.map_to_resources ? path.join(dirs.game, 'resources') : gameAssets
    gameAssets = target
    for (const [name, obj] of Object.entries(index.objects)) {
      const dst = path.join(target, name)
      if (await fileReady(dst, obj.size)) continue
      await fsp.mkdir(path.dirname(dst), { recursive: true })
      await fsp.copyFile(path.join(dirs.assets, 'objects', obj.hash.slice(0, 2), obj.hash), dst)
    }
  }

  return { v, classpath, nativesDir, logConfig, gameAssets, assetIndex: ai.id }
}

export { fetchJson }
