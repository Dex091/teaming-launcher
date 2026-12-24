import fsp from 'node:fs/promises'
import path from 'node:path'
import { installMod, readIndex, writeIndex } from './mods.js'
import { prepareProfile, instanceDir } from './loaders.js'
import { fetchJson, download, sha1File } from './net.js'
import { writeJson } from './json.js'
import { t } from '../../shared/i18n/index.js'

/**
 * Модпак берётся из GitHub-репозитория (brand.config.json → github):
 *   <repo>/<packDir>/pack.json     — описание пака + список файлов с SHA1
 *   <repo>/<packDir>/mods/*.jar    — сами моды
 *   <repo>/<packDir>/config/...    — (по желанию) конфиги и любые другие файлы
 * pack.json собирается командой `npm run pack`. Лаунчер качает файлы напрямую из репозитория,
 * поэтому, чтобы обновить пак, достаточно закоммитить изменения — пересобирать лаунчер не нужно.
 *
 * Если github не задан, используется старый формат из brand.config.json → modpack.mods
 * ("modrinth:<slug>", "curseforge:<id>").
 */

export function parseEntry(s) {
  const m = /^(modrinth|curseforge):([^@\s]+)(?:@(\S+))?$/.exec(String(s).trim())
  if (!m) throw new Error(t("Не понимаю запись мода: «{0}» — нужно modrinth:<slug> или curseforge:<id>", [s]))
  return { source: m[1], id: m[2], version: m[3] }
}

/**
 * Пак сменил id (teaming-pack → magic-medium): старая папка сборки больше не нужна.
 * Миры и скриншоты игрока не трогаем, остальное удаляем; пустую папку — целиком.
 */
export async function dropOldPackDir(dirs, pack) {
  const OLD = 'teaming-pack'
  if (!pack?.id || pack.id === OLD) return
  const dir = path.join(dirs.root, 'instances', OLD)
  const keep = new Set(['saves', 'screenshots'])
  let left = 0
  for (const e of await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const p = path.join(dir, e.name)
    if (keep.has(e.name) && (await fsp.readdir(p).catch(() => [])).length) left++
    else await fsp.rm(p, { recursive: true, force: true })
  }
  if (!left) await fsp.rm(dir, { recursive: true, force: true })
}

export const packProfile = (pack) => ({
  mc: pack.minecraft, loader: pack.loader, loaderVersion: pack.loaderVersion, pack: pack.id || 'teaming-pack'
})

const stateFile = (gameDir) => path.join(gameDir, '.teaming-pack.json')
const fingerprint = (pack) =>
  JSON.stringify(pack.source === 'github' ? [pack.minecraft, pack.loader, pack.files.map((f) => [f.path, f.sha1])] : [pack.minecraft, pack.loader, pack.mods])

const encPath = (p) => p.split('/').map(encodeURIComponent).join('/')
const loaderVersionOf = (pack, fallback) =>
  pack.loaderVersion ?? (pack.minecraft === fallback?.minecraft && pack.loader === fallback?.loader ? fallback?.loaderVersion : undefined)

/* ─────────── Откуда пак ─────────── */

export function githubOf(brand) {
  const g = brand.github || {}
  if (!g.owner || !g.repo) return null
  return { owner: g.owner, repo: g.repo, branch: g.branch || 'main', dir: (g.packDir ?? 'modpack').replace(/^\/+|\/+$/g, '') }
}

/** Тест без GitHub: TEAMING_PACK_URL=<адрес папки с pack.json>. */
async function remoteBase(gh) {
  if (process.env.TEAMING_PACK_URL) return process.env.TEAMING_PACK_URL.replace(/\/+$/, '')
  // берём конкретный коммит ветки: все файлы одной версии и без задержки кеша raw.githubusercontent
  let ref = gh.branch
  try {
    const c = await fetchJson(`https://api.github.com/repos/${gh.owner}/${gh.repo}/commits/${encodeURIComponent(gh.branch)}`, 1, {
      Accept: 'application/vnd.github+json'
    })
    if (c?.sha) ref = c.sha
  } catch {}
  return `https://raw.githubusercontent.com/${gh.owner}/${gh.repo}/${ref}${gh.dir ? '/' + encPath(gh.dir) : ''}`
}

function normalize(manifest, base, fallback) {
  const loader = manifest.loader || 'fabric'
  const files = (manifest.files || [])
    .map((f) => ({ ...f, path: String(f.path).replace(/\\/g, '/').replace(/^\/+/, '') }))
    .filter((f) => f.path && !f.path.split('/').includes('..') && f.sha1)
    // тяжёлые файлы лежат ассетами GitHub-релиза (url); для теста адрес можно подменить через TEAMING_PACK_ASSET_BASE
    .map((f) => (f.url && process.env.TEAMING_PACK_ASSET_BASE ? { ...f, url: process.env.TEAMING_PACK_ASSET_BASE.replace(/\/+$/, '') + '/' + f.url.split('/').pop() } : f))
    .filter((f) => !f.url || /^https?:\/\//.test(f.url))
  return {
    id: manifest.id || fallback?.id || 'teaming-pack',
    name: manifest.name || fallback?.name || t("Модпак"),
    description: manifest.description ?? fallback?.description ?? '',
    minecraft: manifest.minecraft,
    loader,
    loaderVersion: loaderVersionOf({ ...manifest, loader }, fallback),
    server: manifest.server ?? fallback?.server ?? false,
    version: manifest.version,
    source: 'github',
    base,
    files,
    // для интерфейса: «N модов»
    mods: files.filter((f) => /^mods\/[^/]+\.jar$/i.test(f.path)).map((f) => f.title || path.basename(f.path))
  }
}

/**
 * Загружает описание пака. Свежее — из репозитория, при ошибке сети — последнее сохранённое,
 * чтобы играть можно было и без интернета.
 */
export async function loadPack(dirs, brand) {
  const gh = githubOf(brand)
  if (!gh && !process.env.TEAMING_PACK_URL) {
    const p = brand.modpack
    return p?.mods?.length ? { ...p, source: 'legacy' } : null
  }
  try {
    const base = await remoteBase(gh)
    const manifest = await fetchJson(`${base}/pack.json`, 2)
    if (!manifest.minecraft) throw new Error(t("В pack.json нет поля minecraft"))
    const pack = normalize(manifest, base, brand.modpack)
    await writeJson(cacheFile(dirs), pack)
    return pack
  } catch (e) {
    const pack = await cachedPack(dirs, brand)
    return pack && { ...pack, error: e.message }
  }
}

const cacheFile = (dirs) => path.join(dirs.root, 'cache', 'modpack.json')
/** Последнее сохранённое описание пака (или null). */
export async function cachedPack(dirs, brand) {
  try {
    const pack = JSON.parse(await fsp.readFile(cacheFile(dirs), 'utf8'))
    return { ...pack, loaderVersion: loaderVersionOf(pack, brand.modpack), offline: true }
  } catch {
    return null
  }
}

/* ─────────── Статус ─────────── */

export async function packStatus(dirs, pack) {
  if (!pack) return null
  const gameDir = instanceDir(dirs, packProfile(pack))
  let state = null
  try {
    state = JSON.parse(await fsp.readFile(stateFile(gameDir), 'utf8'))
  } catch {}
  return {
    name: pack.name,
    description: pack.description,
    minecraft: pack.minecraft,
    loader: pack.loader,
    source: pack.source,
    version: pack.version,
    offline: !!pack.offline,
    modCount: pack.mods.length,
    installed: !!state,
    upToDate: !!state && state.fingerprint === fingerprint(pack),
    installedAt: state?.installedAt,
    failed: state?.failed || [],
    gameDir
  }
}

/* ─────────── Установка ─────────── */

export async function installPack(dirs, pack, opts) {
  return pack.source === 'github' ? installGithub(dirs, pack, opts) : installLegacy(dirs, pack, opts)
}

async function sha1Of(file) {
  try {
    return await sha1File(file)
  } catch {
    return null
  }
}

const prettyName = (file) =>
  path
    .basename(file, '.jar')
    .replace(/[-_+]?(mc)?\d+(\.\d+)+.*$/i, '')
    .replace(/[-_]+/g, ' ')
    .trim() || path.basename(file)

/** Синхронизирует файлы пака из репозитория: качает новые/изменённые, убирает удалённые. */
async function installGithub(dirs, pack, { onProgress, onLog }) {
  const { versionId, gameDir } = await prepareProfile(dirs, packProfile(pack), onProgress, onLog)
  let prev = {}
  try {
    prev = JSON.parse(await fsp.readFile(stateFile(gameDir), 'utf8'))
  } catch {}
  const prevFiles = new Map((prev.files || []).map((f) => [f.path, f.sha1]))
  const idx = await readIndex(gameDir)
  const failed = []
  const removed = []
  const total = pack.files.length
  let done = 0
  const step = (text) => onProgress({ stage: 'mods', text, done, total })

  const queue = [...pack.files]
  const worker = async () => {
    while (queue.length) {
      const f = queue.shift()
      const dest = path.join(gameDir, ...f.path.split('/'))
      const isMod = /^mods\/[^/]+\.jar$/i.test(f.path)
      try {
        const have = await sha1Of(dest)
        const haveOff = isMod && !have ? await sha1Of(dest + '.disabled') : null
        const userEdited = !isMod && have && have !== f.sha1 && prevFiles.has(f.path) && prevFiles.get(f.path) !== have
        if (have === f.sha1 || haveOff === f.sha1) {
          // уже на месте (или игрок выключил этот мод — оставляем выключенным)
        } else if (f.once && have) {
          // стартовые настройки (options.txt): кладём только при первой установке, дальше они игрока
        } else if (userEdited) {
          onLog(`[TEAMING] Оставил твой изменённый файл: ${f.path}\n`)
        } else {
          step(t("Модпак · {0}/{1} · {2}", [done + 1, total, f.title || path.basename(f.path)]))
          if (haveOff) await fsp.rm(dest + '.disabled', { force: true })
          await download(f.url || `${pack.base}/${encPath(f.path)}`, dest, { sha1: f.sha1 })
        }
      } catch (e) {
        failed.push({ entry: f.path, reason: e.message })
        onLog(`[TEAMING] Не скачался ${f.path}: ${e.message}\n`)
      }
      done++
      step(t("Модпак · {0}/{1}", [done, total]))
    }
  }
  step(t("Модпак · 0/{0}", [total]))
  await Promise.all(Array.from({ length: Math.min(6, total || 1) }, worker))

  // файлы, которые убрали из пака
  const now = new Set(pack.files.map((f) => f.path))
  for (const p of prevFiles.keys()) {
    if (now.has(p)) continue
    const dest = path.join(gameDir, ...p.split('/'))
    await fsp.rm(dest, { force: true })
    await fsp.rm(dest + '.disabled', { force: true })
    onLog(`[TEAMING] Убрал из пака: ${p}\n`)
  }
  // всё лишнее в mods/ (не из пака) — в карантин mods-removed/: сервер пускает только со сборкой
  const allowedJars = new Set(pack.files.filter((f) => /^mods\/[^/]+\.jar$/i.test(f.path)).map((f) => path.basename(f.path)))
  const modsDir = path.join(gameDir, 'mods')
  let present = []
  try {
    present = await fsp.readdir(modsDir, { withFileTypes: true })
  } catch {}
  for (const e of present) {
    if (!e.isFile() || !/\.jar$/i.test(e.name) || allowedJars.has(e.name)) continue
    const qdir = path.join(gameDir, 'mods-removed')
    await fsp.mkdir(qdir, { recursive: true })
    let target = path.join(qdir, e.name)
    if (await sha1Of(target)) target = path.join(qdir, `${Date.now()}-${e.name}`)
    await fsp.rename(path.join(modsDir, e.name), target)
    onLog(`[TEAMING] Лишний мод убран в mods-removed: ${e.name}\n`)
    removed.push(e.name)
  }

  // индекс модов: всё из пака помечаем «из пака», старые записи пака (в т.ч. с Modrinth) убираем
  const packMods = new Map(pack.files.filter((f) => /^mods\/[^/]+\.jar$/i.test(f.path)).map((f) => [path.basename(f.path), f]))
  for (const [file, m] of Object.entries(idx.files)) {
    if (m.managed !== 'pack' || packMods.has(file)) continue
    await fsp.rm(path.join(gameDir, 'mods', file), { force: true })
    await fsp.rm(path.join(gameDir, 'mods', file + '.disabled'), { force: true })
    delete idx.files[file]
  }
  for (const [file, f] of packMods)
    idx.files[file] = { key: `pack:${f.path}`, source: 'github', title: f.title || prettyName(file), icon: f.icon, version: f.version, managed: 'pack', dependency: false }
  await writeIndex(gameDir, idx)

  await fsp.writeFile(
    stateFile(gameDir),
    JSON.stringify(
      {
        fingerprint: failed.length ? 'incomplete' : fingerprint(pack),
        version: pack.version,
        installedAt: new Date().toISOString(),
        files: pack.files.map((f) => ({ path: f.path, sha1: f.sha1 })),
        failed
      },
      null,
      2
    )
  )
  onProgress({ stage: 'mods', text: t("Модпак готов"), done: total, total })
  return { versionId, gameDir, failed, removed }
}

/** Старый формат: список modrinth:/curseforge: в brand.config.json. */
async function installLegacy(dirs, pack, { cfKey, onProgress, onLog }) {
  const profile = packProfile(pack)
  const { versionId, gameDir } = await prepareProfile(dirs, profile, onProgress, onLog)
  const ctx = { mc: pack.minecraft, loader: pack.loader, gameDir, cfKey, managed: 'pack', onWarn: (w) => onLog(`[TEAMING] ${w}\n`) }
  const idx = await readIndex(gameDir)
  const seen = new Set()
  const failed = []
  for (const [i, raw] of pack.mods.entries()) {
    try {
      const entry = parseEntry(raw)
      onProgress({ stage: 'mods', text: t("Моды пака · {0}/{1}", [i + 1, pack.mods.length]), done: i, total: pack.mods.length })
      ctx.onStep = (title) => onProgress({ stage: 'mods', text: t("Моды пака · {0}/{1} · {2}", [i + 1, pack.mods.length, title]), done: i, total: pack.mods.length })
      await installMod(entry, ctx, seen, idx)
    } catch (e) {
      failed.push({ entry: String(raw), reason: e.message, url: e.url })
      onLog(`[TEAMING] Не удалось поставить ${raw}: ${e.message}\n`)
    }
  }
  for (const [file, m] of Object.entries(idx.files)) {
    if (m.managed !== 'pack' || seen.has(m.key)) continue
    await fsp.rm(path.join(gameDir, 'mods', file), { force: true })
    await fsp.rm(path.join(gameDir, 'mods', file + '.disabled'), { force: true })
    delete idx.files[file]
    onLog(`[TEAMING] Убрал из пака: ${m.title}\n`)
  }
  await writeIndex(gameDir, idx)
  await fsp.writeFile(stateFile(gameDir), JSON.stringify({ fingerprint: fingerprint(pack), installedAt: new Date().toISOString(), failed }, null, 2))
  onProgress({ stage: 'mods', text: t("Модпак готов"), done: pack.mods.length, total: pack.mods.length })
  return { versionId, gameDir, failed }
}

