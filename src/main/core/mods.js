import fsp from 'node:fs/promises'
import path from 'node:path'
import { fetchJson, postJson, download, sha1File, fileReady } from './net.js'
import { writeJson } from './json.js'
import { t } from '../../shared/i18n/index.js'

const MR = 'https://api.modrinth.com/v2'
const CF = 'https://api.curseforge.com/v1'
const CF_GAME = 432
const CF_LOADER = { forge: 1, fabric: 4, neoforge: 6, quilt: 5 }

/** Типы контента: тип проекта Modrinth, класс CurseForge, папка в сборке. */
export const TYPES = {
  mod: { mr: 'mod', cf: 6, dir: 'mods', ext: '.jar' },
  resourcepack: { mr: 'resourcepack', cf: 12, dir: 'resourcepacks', ext: '.zip' },
  shader: { mr: 'shader', cf: 6552, dir: 'shaderpacks', ext: '.zip' },
  datapack: { mr: 'datapack', cf: 6945, dir: 'datapacks', ext: '.zip' },
  modpack: { mr: 'modpack', cf: 4471 }
}
const typeOf = (type) => TYPES[type] || TYPES.mod
const usesLoader = (type) => !type || type === 'mod' || type === 'modpack'
const realLoader = (l) => (l && l !== 'vanilla' ? l : undefined)
/** Фильтр загрузчиков для версий Modrinth: у модов — загрузчик сборки, у паков — свой «загрузчик». */
const mrLoaders = (type, loader) =>
  usesLoader(type) ? (realLoader(loader) ? [loader] : undefined) : type === 'datapack' ? ['datapack'] : type === 'resourcepack' ? ['minecraft'] : undefined

const q = (o) =>
  Object.entries(o)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&')

/** Имя файла из интерфейса: только имя, без путей. */
function safeName(file) {
  if (!file || path.basename(file) !== file || file === '.' || file === '..') throw new Error(t("Неверное имя файла"))
  return file
}

/** Папка типа в сборке; датапак можно поставить прямо в мир: saves/<мир>/datapacks. */
export const dirOf = (type, world) => (type === 'datapack' && world ? path.join('saves', safeName(world), 'datapacks') : typeOf(type).dir)

/* ─────────── Modrinth ─────────── */

const MR_SORT = { relevance: 'relevance', downloads: 'downloads', newest: 'newest', updated: 'updated' }

async function mrSearch({ type = 'mod', query, mc, loader, categories = [], sort, offset = 0 }) {
  const facets = [[`project_type:${typeOf(type).mr}`]]
  if (mc) facets.push([`versions:${mc}`])
  if (usesLoader(type) && realLoader(loader)) facets.push([`categories:${loader}`])
  for (const c of categories) facets.push([`categories:${c}`])
  const index = MR_SORT[sort] || (query ? 'relevance' : 'downloads')
  const r = await fetchJson(`${MR}/search?${q({ query, limit: 20, offset, index, facets: JSON.stringify(facets) })}`)
  return {
    total: r.total_hits,
    hits: r.hits.map((h) => ({
      source: 'modrinth',
      type,
      id: h.project_id,
      slug: h.slug,
      title: h.title,
      author: h.author,
      description: h.description,
      icon: h.icon_url,
      downloads: h.downloads,
      follows: h.follows,
      updated: h.date_modified,
      categories: h.display_categories || [],
      url: `https://modrinth.com/${h.project_type}/${h.slug}`
    }))
  }
}

async function mrResolve(id, mc, loader, versionPin, type = 'mod') {
  const project = await fetchJson(`${MR}/project/${encodeURIComponent(id)}`)
  let versions
  if (versionPin) versions = [await fetchJson(`${MR}/version/${encodeURIComponent(versionPin)}`)]
  else {
    const loaders = mrLoaders(type, loader)
    versions = await fetchJson(
      `${MR}/project/${encodeURIComponent(id)}/version?${q({ loaders: loaders && JSON.stringify(loaders), game_versions: mc ? JSON.stringify([mc]) : undefined })}`
    )
  }
  const ver = versions.find((v) => v.version_type === 'release') || versions[0]
  if (!ver) throw new Error(t("«{0}» нет для {1} ({2})", [project.title, mc || '—', loader || '—']))
  const file = ver.files.find((f) => f.primary) || ver.files[0]
  return {
    key: `modrinth:${project.id}`,
    title: project.title,
    icon: project.icon_url,
    versionId: ver.id,
    versionName: ver.version_number,
    file: { url: file.url, name: file.filename, sha1: file.hashes?.sha1, size: file.size },
    deps: ver.dependencies
      .filter((d) => d.dependency_type === 'required' && d.project_id)
      .map((d) => ({ source: 'modrinth', id: d.project_id }))
  }
}

/* ─────────── CurseForge (нужен API-ключ) ─────────── */

function cfHeaders(key) {
  if (!key) {
    const e = new Error(t("Для CurseForge нужен API-ключ: впиши curseforgeApiKey в brand.config.json"))
    e.code = 'NO_KEY'
    throw e
  }
  return { 'x-api-key': key, Accept: 'application/json' }
}

const CF_SORT = { downloads: 6, newest: 11, updated: 3 }

async function cfSearch({ type = 'mod', query, mc, loader, categories = [], sort, offset = 0, cfKey }) {
  const r = await fetchJson(
    `${CF}/mods/search?${q({
      gameId: CF_GAME,
      classId: typeOf(type).cf,
      searchFilter: query,
      gameVersion: mc,
      modLoaderType: usesLoader(type) ? CF_LOADER[loader] : undefined,
      categoryIds: categories.length ? JSON.stringify(categories.map(Number)) : undefined,
      sortField: CF_SORT[sort] || (query ? 1 : 2),
      sortOrder: 'desc',
      index: offset,
      pageSize: 20
    })}`,
    3,
    cfHeaders(cfKey)
  )
  return {
    total: Math.min(r.pagination?.totalCount ?? r.data.length, 10000), // CurseForge не отдаёт дальше 10 000-го
    hits: r.data.map((m) => ({
      source: 'curseforge',
      type,
      id: String(m.id),
      slug: m.slug,
      title: m.name,
      author: m.authors?.[0]?.name,
      description: m.summary,
      icon: m.logo?.thumbnailUrl,
      downloads: m.downloadCount,
      updated: m.dateModified,
      categories: (m.categories || []).map((c) => c.name),
      url: m.links?.websiteUrl
    }))
  }
}

const cfFileRelease = (f) => ['', 'release', 'beta', 'alpha'][f.releaseType] || 'release'

async function cfResolve(id, mc, loader, cfKey, filePin, type = 'mod') {
  const h = cfHeaders(cfKey)
  const mod = (await fetchJson(`${CF}/mods/${id}`, 3, h)).data
  let file
  if (filePin) file = (await fetchJson(`${CF}/mods/${id}/files/${filePin}`, 3, h)).data
  else {
    const files = (
      await fetchJson(`${CF}/mods/${id}/files?${q({ gameVersion: mc, modLoaderType: usesLoader(type) ? CF_LOADER[loader] : undefined, pageSize: 30 })}`, 3, h)
    ).data
    files.sort((a, b) => new Date(b.fileDate) - new Date(a.fileDate))
    file = files.find((f) => f.releaseType === 1) || files[0]
  }
  if (!file) throw new Error(t("«{0}» нет для {1} ({2})", [mod.name, mc || '—', loader || '—']))
  if (!file.downloadUrl) {
    // автор запретил скачивание сторонними лаунчерами — только вручную с сайта
    const e = new Error(t("Автор «{0}» разрешает скачивание только с сайта CurseForge", [mod.name]))
    e.code = 'MANUAL'
    e.url = mod.links?.websiteUrl
    throw e
  }
  return {
    key: `curseforge:${mod.id}`,
    title: mod.name,
    icon: mod.logo?.thumbnailUrl,
    versionId: String(file.id),
    versionName: file.displayName,
    file: {
      url: file.downloadUrl,
      name: file.fileName,
      sha1: file.hashes?.find((x) => x.algo === 1)?.value,
      size: file.fileLength
    },
    deps: (file.dependencies || []).filter((d) => d.relationType === 3).map((d) => ({ source: 'curseforge', id: String(d.modId) }))
  }
}

/* ─────────── Общее ─────────── */

/** 403 от CurseForge — ключ есть, но доступ к модам ещё не одобрен (или ключ отозван). */
function cfFriendly(e) {
  if (e?.status === 403) {
    const f = new Error(t("CurseForge пока не дал этому ключу доступ к модам — дождись одобрения заявки в console.curseforge.com"))
    f.code = 'NO_ACCESS'
    return f
  }
  return e
}
const viaCf = async (fn) => {
  try {
    return await fn()
  } catch (e) {
    throw cfFriendly(e)
  }
}

export async function searchMods(opts) {
  if (opts.source !== 'curseforge') return mrSearch(opts)
  return viaCf(() => cfSearch(opts))
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1).replace(/-/g, ' ')
const catCache = new Map()
/** Категории каталога для типа: [{id, name, group}]. */
export async function getCategories({ source, type = 'mod', cfKey }) {
  const k = `${source}:${type}`
  if (catCache.has(k)) return catCache.get(k)
  let list
  if (source === 'curseforge') {
    const r = await viaCf(() => fetchJson(`${CF}/categories?${q({ gameId: CF_GAME, classId: typeOf(type).cf })}`, 3, cfHeaders(cfKey)))
    list = r.data.filter((c) => !c.isClass).map((c) => ({ id: String(c.id), name: c.name }))
  } else {
    const r = await fetchJson(`${MR}/tag/category`)
    list = r.filter((c) => c.project_type === typeOf(type).mr).map((c) => ({ id: c.name, name: cap(c.name), group: c.header }))
  }
  list.sort((a, b) => a.name.localeCompare(b.name))
  catCache.set(k, list)
  return list
}

/** Страница проекта: описание, галерея, ссылки. body — markdown (Modrinth) или HTML (CurseForge). */
export async function getProject({ source, id, cfKey }) {
  if (source === 'curseforge') {
    const h = cfHeaders(cfKey)
    const [m, d] = await viaCf(() =>
      Promise.all([fetchJson(`${CF}/mods/${encodeURIComponent(id)}`, 3, h), fetchJson(`${CF}/mods/${encodeURIComponent(id)}/description`, 3, h).catch(() => ({ data: '' }))])
    )
    const x = m.data
    return {
      source,
      id: String(x.id),
      title: x.name,
      author: x.authors?.[0]?.name,
      description: x.summary,
      body: d.data || '',
      html: true,
      icon: x.logo?.thumbnailUrl,
      downloads: x.downloadCount,
      updated: x.dateModified,
      categories: (x.categories || []).map((c) => c.name),
      gallery: (x.screenshots || []).map((s) => ({ url: s.url, thumb: s.thumbnailUrl, title: s.title })),
      links: { site: x.links?.websiteUrl, source: x.links?.sourceUrl, issues: x.links?.issuesUrl, wiki: x.links?.wikiUrl }
    }
  }
  const p = await fetchJson(`${MR}/project/${encodeURIComponent(id)}`)
  return {
    source,
    id: p.id,
    title: p.title,
    description: p.description,
    body: p.body || '',
    html: false,
    icon: p.icon_url,
    downloads: p.downloads,
    follows: p.followers,
    updated: p.updated,
    categories: p.categories || [],
    license: p.license?.id,
    gallery: (p.gallery || []).map((g) => ({ url: g.raw_url || g.url, thumb: g.url, title: g.title })),
    links: {
      site: `https://modrinth.com/${p.project_type}/${p.slug}`,
      source: p.source_url,
      issues: p.issues_url,
      wiki: p.wiki_url,
      discord: p.discord_url
    }
  }
}

/** Версии проекта (свежие сверху); mc/loader — необязательные фильтры. */
export async function getVersions({ source, id, type = 'mod', mc, loader, cfKey }) {
  if (source === 'curseforge') {
    const files = (
      await viaCf(() =>
        fetchJson(
          `${CF}/mods/${encodeURIComponent(id)}/files?${q({ gameVersion: mc, modLoaderType: usesLoader(type) ? CF_LOADER[loader] : undefined, pageSize: 50 })}`,
          3,
          cfHeaders(cfKey)
        )
      )
    ).data
    files.sort((a, b) => new Date(b.fileDate) - new Date(a.fileDate))
    return files.map((f) => ({
      id: String(f.id),
      name: f.displayName,
      type: cfFileRelease(f),
      date: f.fileDate,
      mc: (f.gameVersions || []).filter((v) => /^\d/.test(v)),
      loaders: (f.gameVersions || []).filter((v) => !/^\d/.test(v) && !/^(client|server)$/i.test(v)).map((v) => v.toLowerCase()),
      downloads: f.downloadCount,
      manual: !f.downloadUrl
    }))
  }
  const loaders = mrLoaders(type, loader)
  const vs = await fetchJson(
    `${MR}/project/${encodeURIComponent(id)}/version?${q({ loaders: loaders && JSON.stringify(loaders), game_versions: mc ? JSON.stringify([mc]) : undefined })}`
  )
  return vs.map((v) => ({
    id: v.id,
    name: v.version_number,
    type: v.version_type,
    date: v.date_published,
    mc: v.game_versions,
    loaders: v.loaders,
    downloads: v.downloads
  }))
}

/** Найти версию для установки (без скачивания) — нужно импорту модпаков. */
export const resolveProject = (ref, ctx) =>
  ref.source === 'curseforge'
    ? viaCf(() => cfResolve(ref.id, ctx.mc, ctx.loader, ctx.cfKey, ref.version, ctx.type))
    : mrResolve(ref.id, ctx.mc, ctx.loader, ref.version, ctx.type)

const indexFile = (gameDir, dir) => path.join(gameDir, dir, '.teaming-mods.json')

export async function readIndex(gameDir, dir = 'mods') {
  try {
    return JSON.parse(await fsp.readFile(indexFile(gameDir, dir), 'utf8'))
  } catch {
    return { files: {} }
  }
}
const writeIndex = (gameDir, idx, dir = 'mods') => writeJson(indexFile(gameDir, dir), idx)

/**
 * Ставит проект (мод, ресурспак, шейдер, датапак) и обязательные зависимости мода в папку его типа.
 * ctx: { mc, loader, gameDir, cfKey, type?, managed?, onStep? }
 * Возвращает список установленных/обновлённых.
 */
export async function installMod(ref, ctx, seen = new Set(), idx = null) {
  const type = ctx.type || 'mod'
  const dir = dirOf(type, ctx.world)
  const own = !idx
  idx = idx || (await readIndex(ctx.gameDir, dir))
  const tag = `${ref.source}:${ref.id}`
  if (seen.has(tag)) return []
  seen.add(tag)

  const res = await resolveProject(ref, { ...ctx, type })
  seen.add(res.key)
  ctx.onStep?.(res.title)

  const typeDir = path.join(ctx.gameDir, dir)
  const done = []
  const current = Object.entries(idx.files).find(([, m]) => m.key === res.key)
  // файл могли удалить руками — тогда запись в индексе ничего не значит
  const isOn = current && (await fileReady(path.join(typeDir, current[0])))
  const isOff = current && !isOn && (await fileReady(path.join(typeDir, current[0] + '.disabled')))
  if (!(isOn || isOff) || current[1].versionId !== res.versionId) {
    const name = safeName(res.file.name)
    await download(res.file.url, path.join(typeDir, name), { sha1: res.file.sha1 })
    // старый файл убираем только после того, как новый скачался
    if (current && current[0] !== name) {
      await fsp.rm(path.join(typeDir, current[0]), { force: true })
      delete idx.files[current[0]]
    }
    if (current) await fsp.rm(path.join(typeDir, current[0] + '.disabled'), { force: true })
    // мод был выключен — после обновления остаётся выключенным
    if (isOff) await fsp.rename(path.join(typeDir, name), path.join(typeDir, name + '.disabled'))
    done.push(res.title)
  }
  const prev = current?.[1]
  idx.files[res.file.name] = {
    key: res.key,
    source: ref.source,
    title: res.title,
    icon: res.icon,
    versionId: res.versionId,
    version: res.versionName,
    managed: prev?.managed === 'pack' || ctx.managed === 'pack' ? 'pack' : 'user',
    dependency: !!ref.dependency && prev?.dependency !== false
  }

  if (type === 'mod')
    for (const d of res.deps) {
      if (seen.has(`${d.source}:${d.id}`)) continue
      const have = Object.entries(idx.files).find(([, m]) => m.key === `${d.source}:${d.id}`)?.[0]
      if (have && ((await fileReady(path.join(typeDir, have))) || (await fileReady(path.join(typeDir, have + '.disabled'))))) continue
      try {
        done.push(...(await installMod({ ...d, dependency: true }, ctx, seen, idx)))
      } catch (e) {
        // зависимость с другого сайта может называться иначе — не роняем установку
        ctx.onWarn?.(t("Зависимость не найдена: {0}", [e.message]))
      }
    }
  if (own) await writeIndex(ctx.gameDir, idx, dir)
  return done
}

/** Установленное в сборке по типу (вместе с выключенными файлами). */
export async function listContent(gameDir, type = 'mod', world) {
  const { ext } = typeOf(type)
  const dir = dirOf(type, world)
  const idx = await readIndex(gameDir, dir)
  let files = []
  try {
    files = await fsp.readdir(path.join(gameDir, dir), { withFileTypes: true })
  } catch {}
  return files
    .filter((f) => f.isFile() && (f.name.endsWith(ext) || f.name.endsWith(ext + '.disabled')))
    .map(({ name: f }) => {
      const name = f.replace(/\.disabled$/, '')
      const meta = idx.files[name] || {}
      return {
        file: name,
        key: meta.key,
        enabled: !f.endsWith('.disabled'),
        title: meta.title || name.replace(new RegExp(`\\${ext}$`), ''),
        icon: meta.icon,
        version: meta.version,
        versionId: meta.versionId,
        source: meta.source || 'local',
        managed: meta.managed || 'user',
        dependency: !!meta.dependency
      }
    })
    .sort((a, b) => a.title.localeCompare(b.title))
}
export const listMods = (gameDir) => listContent(gameDir, 'mod')

export async function removeContent(gameDir, file, type = 'mod', world) {
  const dir = dirOf(type, world)
  safeName(file)
  const d = path.join(gameDir, dir)
  await fsp.rm(path.join(d, file), { force: true })
  await fsp.rm(path.join(d, file + '.disabled'), { force: true })
  const idx = await readIndex(gameDir, dir)
  delete idx.files[file]
  await writeIndex(gameDir, idx, dir)
}

export async function toggleContent(gameDir, file, enabled, type = 'mod', world) {
  const d = path.join(gameDir, dirOf(type, world))
  const on = path.join(d, safeName(file))
  const off = on + '.disabled'
  await fsp.rename(enabled ? off : on, enabled ? on : off).catch((e) => {
    if (e.code !== 'ENOENT') throw e // ENOENT — уже переключён (двойной клик)
  })
}

/**
 * Ищет обновления установленного: Modrinth — пакетно по SHA1 файлов (заодно опознаёт файлы,
 * положенные вручную), CurseForge — по записи в индексе. Возвращает { [file]: {versionId, version} }.
 */
export async function checkUpdates(gameDir, type, { mc, loader, cfKey, world }) {
  const dir = dirOf(type, world)
  const idx = await readIndex(gameDir, dir)
  const items = (await listContent(gameDir, type, world)).filter((m) => m.managed !== 'pack')
  const updates = {}
  let changed = false

  const byHash = {}
  for (const m of items) {
    if (m.source === 'curseforge') continue
    const h = await sha1File(path.join(gameDir, dir, m.enabled ? m.file : m.file + '.disabled')).catch(() => null)
    if (h) byHash[h] = m
  }
  const hashes = Object.keys(byHash)
  if (hashes.length) {
    const [cur, latest] = await Promise.all([
      postJson(`${MR}/version_files`, { hashes, algorithm: 'sha1' }),
      postJson(`${MR}/version_files/update`, { hashes, algorithm: 'sha1', loaders: mrLoaders(type, loader), game_versions: mc ? [mc] : undefined })
    ])
    const unknown = hashes.filter((h) => cur[h] && byHash[h].key !== `modrinth:${cur[h].project_id}`)
    if (unknown.length) {
      const ids = [...new Set(unknown.map((h) => cur[h].project_id))]
      const projects = await fetchJson(`${MR}/projects?ids=${encodeURIComponent(JSON.stringify(ids))}`).catch(() => [])
      const byId = Object.fromEntries(projects.map((p) => [p.id, p]))
      for (const h of unknown) {
        const v = cur[h]
        const m = byHash[h]
        const p = byId[v.project_id]
        idx.files[m.file] = {
          ...idx.files[m.file],
          key: `modrinth:${v.project_id}`,
          source: 'modrinth',
          title: p?.title || m.title,
          icon: p?.icon_url,
          versionId: v.id,
          version: v.version_number,
          managed: 'user',
          dependency: !!idx.files[m.file]?.dependency
        }
        changed = true
      }
    }
    await Promise.all(
      hashes.map(async (h) => {
        const now = cur[h]
        let next = latest[h]
        if (!now || !next || next.id === now.id) return
        // свежая — бета: предлагаем последний релиз (если стоит релиз), как при обычной установке
        if (next.version_type !== 'release' && now.version_type === 'release') {
          const r = await mrResolve(now.project_id, mc, loader, null, type).catch(() => null)
          next = r && { id: r.versionId, version_number: r.versionName, date_published: (await fetchJson(`${MR}/version/${r.versionId}`).catch(() => ({}))).date_published }
        }
        if (next && next.id !== now.id && new Date(next.date_published) > new Date(now.date_published))
          updates[byHash[h].file] = { versionId: next.id, version: next.version_number }
      })
    )
  }

  const cf = items.filter((m) => m.source === 'curseforge' && m.key)
  if (cf.length && cfKey)
    await Promise.all(
      cf.map(async (m) => {
        try {
          const r = await cfResolve(m.key.split(':')[1], mc, loader, cfKey, null, type)
          if (r.versionId !== m.versionId) updates[m.file] = { versionId: r.versionId, version: r.versionName }
        } catch {}
      })
    )
  if (changed) await writeIndex(gameDir, idx, dir)
  return updates
}

export { writeIndex }
