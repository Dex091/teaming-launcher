import fsp from 'node:fs/promises'
import path from 'node:path'
import { fetchJson, download } from './net.js'
import { t } from '../../shared/i18n/index.js'

const MR = 'https://api.modrinth.com/v2'
const CF = 'https://api.curseforge.com/v1'
const CF_GAME = 432
const CF_CLASS_MOD = 6
const CF_LOADER = { forge: 1, fabric: 4, neoforge: 6, quilt: 5 }

const q = (o) =>
  Object.entries(o)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&')

/* ─────────── Modrinth ─────────── */

async function mrSearch({ query, mc, loader, offset = 0 }) {
  const facets = [['project_type:mod'], [`versions:${mc}`], [`categories:${loader}`]]
  const r = await fetchJson(`${MR}/search?${q({ query, limit: 20, offset, index: query ? 'relevance' : 'downloads', facets: JSON.stringify(facets) })}`)
  return {
    total: r.total_hits,
    hits: r.hits.map((h) => ({
      source: 'modrinth',
      id: h.project_id,
      slug: h.slug,
      title: h.title,
      author: h.author,
      description: h.description,
      icon: h.icon_url,
      downloads: h.downloads,
      url: `https://modrinth.com/mod/${h.slug}`
    }))
  }
}

async function mrResolve(id, mc, loader, versionPin) {
  const project = await fetchJson(`${MR}/project/${encodeURIComponent(id)}`)
  let versions
  if (versionPin) versions = [await fetchJson(`${MR}/version/${encodeURIComponent(versionPin)}`)]
  else
    versions = await fetchJson(
      `${MR}/project/${encodeURIComponent(id)}/version?${q({ loaders: JSON.stringify([loader]), game_versions: JSON.stringify([mc]) })}`
    )
  const ver = versions.find((v) => v.version_type === 'release') || versions[0]
  if (!ver) throw new Error(t("«{0}» нет для {1} ({2})", [project.title, mc, loader]))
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

async function cfSearch({ query, mc, loader, offset = 0, cfKey }) {
  const r = await fetchJson(
    `${CF}/mods/search?${q({
      gameId: CF_GAME,
      classId: CF_CLASS_MOD,
      searchFilter: query,
      gameVersion: mc,
      modLoaderType: CF_LOADER[loader],
      sortField: query ? 1 : 2,
      sortOrder: 'desc',
      index: offset,
      pageSize: 20
    })}`,
    3,
    cfHeaders(cfKey)
  )
  return {
    total: r.pagination?.totalCount ?? r.data.length,
    hits: r.data.map((m) => ({
      source: 'curseforge',
      id: String(m.id),
      slug: m.slug,
      title: m.name,
      author: m.authors?.[0]?.name,
      description: m.summary,
      icon: m.logo?.thumbnailUrl,
      downloads: m.downloadCount,
      url: m.links?.websiteUrl
    }))
  }
}

async function cfResolve(id, mc, loader, cfKey, filePin) {
  const h = cfHeaders(cfKey)
  const mod = (await fetchJson(`${CF}/mods/${id}`, 3, h)).data
  let file
  if (filePin) file = (await fetchJson(`${CF}/mods/${id}/files/${filePin}`, 3, h)).data
  else {
    const files = (await fetchJson(`${CF}/mods/${id}/files?${q({ gameVersion: mc, modLoaderType: CF_LOADER[loader], pageSize: 30 })}`, 3, h)).data
    files.sort((a, b) => new Date(b.fileDate) - new Date(a.fileDate))
    file = files.find((f) => f.releaseType === 1) || files[0]
  }
  if (!file) throw new Error(t("«{0}» нет для {1} ({2})", [mod.name, mc, loader]))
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

export async function searchMods(opts) {
  if (opts.source !== 'curseforge') return mrSearch(opts)
  try {
    return await cfSearch(opts)
  } catch (e) {
    throw cfFriendly(e)
  }
}

const indexFile = (gameDir) => path.join(gameDir, 'mods', '.teaming-mods.json')

export async function readIndex(gameDir) {
  try {
    return JSON.parse(await fsp.readFile(indexFile(gameDir), 'utf8'))
  } catch {
    return { files: {} }
  }
}
async function writeIndex(gameDir, idx) {
  await fsp.mkdir(path.join(gameDir, 'mods'), { recursive: true })
  await fsp.writeFile(indexFile(gameDir), JSON.stringify(idx, null, 2))
}

/**
 * Ставит мод и все обязательные зависимости в <gameDir>/mods.
 * ctx: { mc, loader, gameDir, cfKey, managed?, onStep? }
 * Возвращает список установленных/обновлённых модов.
 */
export async function installMod(ref, ctx, seen = new Set(), idx = null) {
  const own = !idx
  idx = idx || (await readIndex(ctx.gameDir))
  const tag = `${ref.source}:${ref.id}`
  if (seen.has(tag)) return []
  seen.add(tag)

  const res =
    ref.source === 'curseforge'
      ? await cfResolve(ref.id, ctx.mc, ctx.loader, ctx.cfKey, ref.version).catch((e) => {
          throw cfFriendly(e)
        })
      : await mrResolve(ref.id, ctx.mc, ctx.loader, ref.version)
  seen.add(res.key)
  ctx.onStep?.(res.title)

  const modsDir = path.join(ctx.gameDir, 'mods')
  const done = []
  const current = Object.entries(idx.files).find(([, m]) => m.key === res.key)
  if (!current || current[1].versionId !== res.versionId) {
    if (current) await fsp.rm(path.join(modsDir, current[0]), { force: true })
    if (current) await fsp.rm(path.join(modsDir, current[0] + '.disabled'), { force: true })
    if (current) delete idx.files[current[0]]
    await download(res.file.url, path.join(modsDir, res.file.name), { sha1: res.file.sha1 })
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

  for (const d of res.deps) {
    const already = Object.values(idx.files).some((m) => m.key === `${d.source}:${d.id}`)
    if (already || seen.has(`${d.source}:${d.id}`)) continue
    try {
      done.push(...(await installMod({ ...d, dependency: true }, ctx, seen, idx)))
    } catch (e) {
      // зависимость с другого сайта может называться иначе — не роняем установку
      ctx.onWarn?.(t("Зависимость не найдена: {0}", [e.message]))
    }
  }
  if (own) await writeIndex(ctx.gameDir, idx)
  return done
}

export async function listMods(gameDir) {
  const idx = await readIndex(gameDir)
  let files = []
  try {
    files = await fsp.readdir(path.join(gameDir, 'mods'))
  } catch {}
  return files
    .filter((f) => f.endsWith('.jar') || f.endsWith('.jar.disabled'))
    .map((f) => {
      const name = f.replace(/\.disabled$/, '')
      const meta = idx.files[name] || {}
      return {
        file: name,
        key: meta.key,
        enabled: !f.endsWith('.disabled'),
        title: meta.title || name.replace(/\.jar$/, ''),
        icon: meta.icon,
        version: meta.version,
        source: meta.source || 'local',
        managed: meta.managed || 'user',
        dependency: !!meta.dependency
      }
    })
    .sort((a, b) => a.title.localeCompare(b.title))
}

export async function removeMod(gameDir, file) {
  const dir = path.join(gameDir, 'mods')
  await fsp.rm(path.join(dir, file), { force: true })
  await fsp.rm(path.join(dir, file + '.disabled'), { force: true })
  const idx = await readIndex(gameDir)
  delete idx.files[file]
  await writeIndex(gameDir, idx)
}

export async function toggleMod(gameDir, file, enabled) {
  const dir = path.join(gameDir, 'mods')
  const on = path.join(dir, file)
  const off = on + '.disabled'
  if (enabled) await fsp.rename(off, on).catch(() => {})
  else await fsp.rename(on, off).catch(() => {})
}

export { writeIndex }
