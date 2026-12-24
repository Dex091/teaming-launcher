import fsp from 'node:fs/promises'
import path from 'node:path'
import { fetchJson, download, fileReady } from './net.js'
import { t } from '../../shared/i18n/index.js'

const MANIFEST = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json'
let manifest = null

export async function getManifest() {
  if (!manifest) manifest = await fetchJson(MANIFEST)
  return manifest
}

export async function installedVersions(dirs) {
  try {
    const ids = await fsp.readdir(dirs.versions)
    const out = []
    for (const id of ids) {
      if (await fileReady(path.join(dirs.versions, id, id + '.json'))) out.push(id)
    }
    return out
  } catch {
    return []
  }
}

export async function listVersions(dirs) {
  const installed = await installedVersions(dirs)
  try {
    const m = await getManifest()
    return {
      online: true,
      latest: m.latest,
      installed,
      versions: m.versions.map((v) => ({ id: v.id, type: v.type, releaseTime: v.releaseTime }))
    }
  } catch {
    return {
      online: false,
      latest: { release: installed[0] },
      installed,
      versions: installed.map((id) => ({ id, type: 'release', releaseTime: null }))
    }
  }
}

async function readVersionJson(dirs, id) {
  const file = path.join(dirs.versions, id, id + '.json')
  try {
    const m = await getManifest()
    const entry = m.versions.find((v) => v.id === id)
    if (entry && !(await fileReady(file))) await download(entry.url, file, { sha1: entry.sha1 })
  } catch {
    /* офлайн — используем то, что есть на диске */
  }
  if (!(await fileReady(file))) throw new Error(t("Версия {0} ещё не скачана — нужен интернет", [id]))
  return JSON.parse(await fsp.readFile(file, 'utf8'))
}

/** Загружает JSON версии и сливает с родителем (inheritsFrom — для Fabric/Forge в будущем). */
export async function resolveVersion(dirs, id) {
  const v = await readVersionJson(dirs, id)
  if (!v.inheritsFrom) return { ...v, jar: v.jar || v.id }
  const parent = await resolveVersion(dirs, v.inheritsFrom)
  return {
    ...parent,
    ...v,
    jar: parent.jar,
    libraries: [...(v.libraries || []), ...(parent.libraries || [])],
    arguments: {
      game: [...(parent.arguments?.game || []), ...(v.arguments?.game || [])],
      jvm: [...(parent.arguments?.jvm || []), ...(v.arguments?.jvm || [])],
      'default-user-jvm': parent.arguments?.['default-user-jvm']
    },
    minecraftArguments: v.minecraftArguments || parent.minecraftArguments
  }
}
