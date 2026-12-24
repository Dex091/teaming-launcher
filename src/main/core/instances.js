import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import AdmZip from 'adm-zip'
import { download, downloadAll, postJson } from './net.js'
import { resolveProject, checkUpdates, readIndex, writeIndex } from './mods.js'
import { instanceDir, LOADERS } from './loaders.js'
import { writeJson } from './json.js'
import { t } from '../../shared/i18n/index.js'

/**
 * Сборки (instances.json в корне лаунчера). Ключ сборки — имя её папки в instances/:
 *   «1.21.1-fabric» (версия + загрузчик), id нашего модпака, id своей сборки; у ванили — «1.21.1-vanilla».
 * Запись: { name?, mc, loader, custom?, icon?, settings?, playtime (мс), lastPlayed, created, from? }.
 */
const metaFile = (dirs) => path.join(dirs.root, 'instances.json')
let cache = null

export function instancesMeta(dirs) {
  if (!cache) {
    try {
      cache = JSON.parse(fs.readFileSync(metaFile(dirs), 'utf8'))
    } catch {
      cache = {}
    }
  }
  return cache
}

const saveMeta = (dirs) => writeJson(metaFile(dirs), cache)

export async function patchInstance(dirs, key, patch) {
  const all = instancesMeta(dirs)
  if (patch === null) delete all[key]
  else all[key] = { ...all[key], ...patch }
  await saveMeta(dirs)
  return all[key]
}

export const instanceKey = (p) => p.inst || p.pack || `${p.mc}-${p.loader || 'vanilla'}`
export const validKey = (k) => typeof k === 'string' && /^[\w.+-]{1,80}$/.test(k) && k !== '.' && k !== '..'

/** Настройки, которые у сборки могут быть своими (поверх общих). */
export const OVERRIDABLE = ['ramMax', 'ramMin', 'width', 'height', 'fullscreen', 'javaPath', 'jvmArgs']
export function applyOverrides(settings, meta) {
  const o = meta?.settings
  if (!o) return settings
  const s = { ...settings }
  for (const k of OVERRIDABLE) if (o[k] !== undefined && o[k] !== null) s[k] = o[k]
  return s
}

export async function addPlaytime(dirs, key, ms, base) {
  const m = instancesMeta(dirs)[key] || {}
  return patchInstance(dirs, key, { mc: m.mc || base.mc, loader: m.loader || base.loader, playtime: (m.playtime || 0) + Math.max(0, ms), lastPlayed: Date.now() })
}

async function countMods(dir) {
  try {
    return (await fsp.readdir(path.join(dir, 'mods'))).filter((f) => /\.jar(\.disabled)?$/.test(f)).length
  } catch {
    return 0
  }
}

/** Все сборки: наш модпак, свои, автоматические (папки instances/<mc>-<loader>) и сыгранная ваниль. */
export async function listInstances(dirs, pack) {
  const all = instancesMeta(dirs)
  const out = new Map()
  const add = (key, o) => out.set(key, { key, ...all[key], ...o })
  if (pack) add(pack.id || 'teaming-pack', { name: pack.name, mc: pack.minecraft, loader: pack.loader, kind: 'pack', profile: { pack: true } })
  let folders = []
  try {
    folders = (await fsp.readdir(path.join(dirs.root, 'instances'), { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name)
  } catch {}
  for (const f of folders) {
    const m = /^(.+)-(fabric|forge|neoforge|quilt)$/.exec(f)
    if (!out.has(f) && !all[f]?.custom && m) add(f, { mc: m[1], loader: m[2], kind: 'auto', profile: { mc: m[1], loader: m[2] } })
  }
  for (const [key, m] of Object.entries(all)) {
    if (out.has(key) || !m.mc) continue
    if (m.custom) add(key, { kind: 'custom', profile: { inst: key } })
    else if (key !== `${m.mc}-${m.loader || 'vanilla'}`) {
      // прежний наш модпак под старым id: самой сборки уже нет, а наигранное время — в счёт нынешней
      const cur = pack && out.get(pack.id || 'teaming-pack')
      if (cur) cur.playtime = (cur.playtime || 0) + (m.playtime || 0)
    } else add(key, { kind: 'auto', profile: { mc: m.mc, loader: m.loader || 'vanilla' } })
  }
  const list = [...out.values()]
  for (const i of list) i.modCount = i.loader === 'vanilla' ? 0 : await countMods(instanceDir(dirs, i.profile.pack ? { pack: i.key } : i.profile))
  return list.sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0) || (a.name || a.key).localeCompare(b.name || b.key))
}

const slug = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'build'
const newKey = (name) => `${slug(name)}-${crypto.randomBytes(2).toString('hex')}`

export async function createInstance(dirs, { name, mc, loader, ...rest }) {
  if (!mc) throw new Error(t("Выбери версию игры"))
  if (!LOADERS.includes(loader)) throw new Error(t("Загрузчик {0} пока не поддерживается лаунчером", [loader]))
  const key = newKey(name)
  await fsp.mkdir(path.join(dirs.root, 'instances', key), { recursive: true })
  await patchInstance(dirs, key, { name: String(name || '').trim().slice(0, 60) || `${mc} ${loader}`, mc, loader, custom: true, created: Date.now(), ...rest })
  return key
}

/**
 * Удаляет сборку. Своя и автоматическая — вместе с папкой (миры внутри тоже).
 * Ванильная: у неё общая папка игры с мирами — удаляем только файлы версии из versions/.
 * Наш модпак (packKey) не удаляется: без него не пустит сервер.
 */
export async function deleteInstance(dirs, key, packKey) {
  if (!validKey(key)) throw new Error(t("Сборка не найдена"))
  const m = instancesMeta(dirs)[key]
  // без сети packKey может быть неизвестен — поэтому удаляем только свои и автоматические («1.21.1-fabric»)
  if (key === packKey || !(m?.custom || /-(vanilla|fabric|forge|neoforge|quilt)$/.test(key))) throw new Error(t("Наш модпак удалить нельзя — он нужен для сервера"))
  const vanilla = !m?.custom && (m?.loader === 'vanilla' || key.endsWith('-vanilla'))
  if (vanilla) {
    const mc = m?.mc || key.replace(/-vanilla$/, '')
    if (validKey(mc)) await fsp.rm(path.join(dirs.versions, mc), { recursive: true, force: true })
  } else await fsp.rm(path.join(dirs.root, 'instances', key), { recursive: true, force: true })
  if (m) await patchInstance(dirs, key, null)
}

/** Миры сборки (папки saves/ с level.dat): свежие сверху, с иконкой и числом датапаков. */
export async function listWorlds(gameDir) {
  const saves = path.join(gameDir, 'saves')
  let dirs = []
  try {
    dirs = (await fsp.readdir(saves, { withFileTypes: true })).filter((d) => d.isDirectory())
  } catch {}
  const out = []
  for (const d of dirs) {
    const w = path.join(saves, d.name)
    const st = await fsp.stat(path.join(w, 'level.dat')).catch(() => null)
    if (!st) continue
    const icon = await fsp.readFile(path.join(w, 'icon.png')).then((b) => 'data:image/png;base64,' + b.toString('base64'), () => null)
    const packs = await fsp.readdir(path.join(w, 'datapacks')).then((f) => f.filter((x) => /\.zip(\.disabled)?$/.test(x)).length, () => 0)
    out.push({ id: d.name, played: st.mtimeMs, icon, datapacks: packs })
  }
  return out.sort((a, b) => b.played - a.played)
}

/* ─────────── Импорт модпака с Modrinth / CurseForge ─────────── */

const MR_HOSTS = ['cdn.modrinth.com', 'github.com', 'raw.githubusercontent.com', 'gitlab.com']
const CF_DIR = { 12: 'resourcepacks', 6552: 'shaderpacks', 6945: 'datapacks' }

/** Путь из архива внутри папки сборки (защита от «../» в чужом архиве). */
function inside(dir, rel) {
  const root = path.resolve(dir)
  const p = path.resolve(root, rel)
  if (!p.startsWith(root + path.sep)) throw new Error(t("Небезопасный путь в модпаке: {0}", [rel]))
  return p
}

function extractOverrides(zip, prefixes, dir) {
  for (const e of zip.getEntries()) {
    if (e.isDirectory) continue
    const pre = prefixes.find((p) => e.entryName.startsWith(p))
    if (!pre) continue
    const dest = inside(dir, e.entryName.slice(pre.length))
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, e.getData())
  }
}

const loaderFrom = (deps) =>
  deps['fabric-loader'] ? 'fabric' : deps.forge ? 'forge' : deps.neoforge ? 'neoforge' : deps['quilt-loader'] ? 'quilt' : 'vanilla'

/**
 * Ставит модпак в новую свою сборку. ref: { source, id, version? }; ctx: { mc?, loader?, cfKey, onProgress, onLog }.
 * Возвращает { key, name, failed }.
 */
export async function importModpack(dirs, ref, ctx) {
  const { onProgress, onLog } = ctx
  onProgress({ text: t("Ищу модпак…") })
  const res = await resolveProject(ref, { ...ctx, type: 'modpack' })
  const tmp = path.join(dirs.root, 'tmp', `${Date.now()}-${path.basename(res.file.name)}`)
  onProgress({ text: t("Скачиваю {0}", [res.title]) })
  await download(res.file.url, tmp, { sha1: res.file.sha1 })
  let key
  try {
    const zip = new AdmZip(tmp)
    const failed = []
    let mc, loader, tasks, prefixes, cfIndex
    if (ref.source === 'curseforge') {
      const man = JSON.parse(zip.readAsText('manifest.json'))
      mc = man.minecraft?.version
      const primary = (man.minecraft?.modLoaders || []).find((l) => l.primary) || man.minecraft?.modLoaders?.[0]
      loader = primary ? primary.id.split('-')[0] : 'vanilla'
      prefixes = [`${man.overrides || 'overrides'}/`]
      const h = { 'x-api-key': ctx.cfKey }
      const ids = man.files.map((f) => f.fileID)
      const files = ids.length ? (await postJson('https://api.curseforge.com/v1/mods/files', { fileIds: ids }, h)).data : []
      const modIds = [...new Set(files.map((f) => f.modId))]
      const mods = modIds.length ? (await postJson('https://api.curseforge.com/v1/mods', { modIds }, h)).data : []
      const modById = Object.fromEntries(mods.map((m) => [m.id, m]))
      tasks = []
      cfIndex = {}
      for (const f of files) {
        const m = modById[f.modId]
        if (!f.downloadUrl) {
          failed.push({ entry: m?.name || f.fileName, reason: t("Только с сайта CurseForge"), url: m?.links?.websiteUrl })
          continue
        }
        const dir = CF_DIR[m?.classId] || 'mods'
        tasks.push({ url: f.downloadUrl, rel: `${dir}/${path.basename(f.fileName)}`, sha1: f.hashes?.find((x) => x.algo === 1)?.value, size: f.fileLength })
        ;(cfIndex[dir] ||= {})[path.basename(f.fileName)] = {
          key: `curseforge:${f.modId}`,
          source: 'curseforge',
          title: m?.name || f.displayName,
          icon: m?.logo?.thumbnailUrl,
          versionId: String(f.id),
          version: f.displayName,
          managed: 'user',
          dependency: false
        }
      }
    } else {
      const index = JSON.parse(zip.readAsText('modrinth.index.json'))
      mc = index.dependencies?.minecraft
      loader = loaderFrom(index.dependencies || {})
      prefixes = ['overrides/', 'client-overrides/']
      tasks = []
      for (const f of index.files || []) {
        if (f.env?.client === 'unsupported') continue
        const url = (f.downloads || []).find((u) => {
          try {
            return MR_HOSTS.includes(new URL(u).hostname)
          } catch {
            return false
          }
        })
        if (!url) {
          failed.push({ entry: f.path, reason: t("Источник файла не из разрешённых") })
          continue
        }
        tasks.push({ url, rel: f.path, sha1: f.hashes?.sha1, size: f.fileSize })
      }
    }
    if (!mc) throw new Error(t("В модпаке не указана версия Minecraft"))
    if (!LOADERS.includes(loader)) throw new Error(t("Загрузчик {0} пока не поддерживается лаунчером", [loader]))

    key = await createInstance(dirs, { name: res.title, mc, loader, icon: res.icon, from: { source: ref.source, id: ref.id, versionId: res.versionId, version: res.versionName } })
    const dir = path.join(dirs.root, 'instances', key)
    const list = tasks.map((x) => ({ url: x.url, path: inside(dir, x.rel), sha1: x.sha1, size: x.size }))
    await downloadAll(list, (p) => onProgress({ text: t("{0} · файлы {1}/{2}", [res.title, p.done, p.total]), done: p.done, total: p.total }), 8)
    extractOverrides(zip, prefixes, dir)

    // названия и иконки в «Установленном»
    if (cfIndex)
      for (const [d, files] of Object.entries(cfIndex)) {
        const idx = await readIndex(dir, d)
        Object.assign(idx.files, files)
        await writeIndex(dir, idx, d)
      }
    else
      for (const type of ['mod', 'resourcepack', 'shader'])
        await checkUpdates(dir, type, { mc, loader }).catch((e) => onLog?.(`[TEAMING] ${e.message}\n`))
    for (const f of failed) onLog?.(`[TEAMING] ${f.entry}: ${f.reason}\n`)
    return { key, name: res.title, failed }
  } catch (e) {
    if (key) await deleteInstance(dirs, key).catch(() => {})
    throw e
  } finally {
    await fsp.rm(tmp, { force: true }).catch(() => {})
  }
}
