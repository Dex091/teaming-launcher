import fsp from 'node:fs/promises'
import path from 'node:path'
import { spawn } from 'node:child_process'
import AdmZip from 'adm-zip'
import { fetchJson, download, fileReady } from './net.js'
import { resolveVersion } from './versions.js'
import { ensureJava } from './java.js'
import { t } from '../../shared/i18n/index.js'

const FABRIC = 'https://meta.fabricmc.net/v2'
const FORGE_PROMOS = 'https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json'
const FORGE_MAVEN = 'https://maven.minecraftforge.net/net/minecraftforge/forge'

export const LOADERS = ['vanilla', 'fabric', 'forge']

let cache = null
/** Какие версии Minecraft поддерживают Fabric и Forge. */
export async function loaderSupport() {
  if (cache) return cache
  const [fab, forge] = await Promise.allSettled([fetchJson(`${FABRIC}/versions/game`), fetchJson(FORGE_PROMOS)])
  const res = {
    fabric: fab.status === 'fulfilled' ? fab.value.map((g) => g.version) : [],
    forge:
      forge.status === 'fulfilled'
        ? [...new Set(Object.keys(forge.value.promos).map((k) => k.replace(/-(latest|recommended)$/, '')))]
        : []
  }
  if (res.fabric.length && res.forge.length) cache = res
  return res
}

/** Ставит профиль Fabric (последний стабильный загрузчик). Возвращает id версии. */
export async function installFabric(dirs, mc, onProgress) {
  onProgress({ stage: 'loader', text: t("Подбираю Fabric для {0}", [mc]) })
  const loaders = await fetchJson(`${FABRIC}/versions/loader/${mc}`)
  if (!loaders.length) throw new Error(t("Fabric не поддерживает {0}", [mc]))
  const pick = loaders.find((l) => l.loader.stable) || loaders[0]
  const lv = pick.loader.version
  const id = `fabric-loader-${lv}-${mc}`
  const file = path.join(dirs.versions, id, id + '.json')
  if (!(await fileReady(file))) {
    const prof = await fetchJson(`${FABRIC}/versions/loader/${mc}/${lv}/profile/json`)
    prof.id = id
    await fsp.mkdir(path.dirname(file), { recursive: true })
    await fsp.writeFile(file, JSON.stringify(prof, null, 2))
  }
  return id
}

function run(cmd, args, cwd, onLog) {
  return new Promise((ok, fail) => {
    const p = spawn(cmd, args, { cwd, windowsHide: true })
    p.stdout.setEncoding('utf8')
    p.stderr.setEncoding('utf8')
    p.stdout.on('data', onLog)
    p.stderr.on('data', onLog)
    p.on('error', fail)
    p.on('exit', (code) => (code === 0 ? ok() : fail(new Error(t("Установщик завершился с кодом {0}", [code])))))
  })
}

/** Ставит Forge (рекомендованную сборку) через официальный установщик в тихом режиме. */
export async function installForge(dirs, mc, onProgress, onLog = () => {}) {
  onProgress({ stage: 'loader', text: t("Подбираю Forge для {0}", [mc]) })
  const { promos } = await fetchJson(FORGE_PROMOS)
  const fv = promos[`${mc}-recommended`] || promos[`${mc}-latest`]
  if (!fv) throw new Error(t("Forge не поддерживает {0}", [mc]))
  const full = `${mc}-${fv}`
  const installer = path.join(dirs.root, 'cache', `forge-${full}-installer.jar`)
  if (!(await fileReady(installer))) {
    onProgress({ stage: 'loader', text: t("Скачиваю установщик Forge {0}", [fv]) })
    await download(`${FORGE_MAVEN}/${full}/forge-${full}-installer.jar`, installer)
  }
  const zip = new AdmZip(installer)
  const entry = zip.getEntry('version.json')
  if (!entry) throw new Error(t("Forge {0} слишком старый — поддерживаются версии с 1.13", [full]))
  const id = JSON.parse(zip.readAsText(entry)).id
  if (await fileReady(path.join(dirs.versions, id, id + '.json'))) return id

  // Java нужной версии + обязательный для установщика launcher_profiles.json
  const vanilla = await resolveVersion(dirs, mc)
  const java = await ensureJava(dirs, vanilla.javaVersion?.component || 'jre-legacy', onProgress)
  const lp = path.join(dirs.root, 'launcher_profiles.json')
  if (!(await fileReady(lp))) await fsp.writeFile(lp, JSON.stringify({ profiles: {} }))

  onProgress({ stage: 'loader', text: t("Устанавливаю Forge {0} — это может занять минуту", [fv]) })
  onLog(`[TEAMING] Установка Forge ${full}\n`)
  await run(java, ['-jar', installer, '--installClient', dirs.root], dirs.root, onLog)
  if (!(await fileReady(path.join(dirs.versions, id, id + '.json')))) throw new Error(t("Forge не установился — подробности в консоли"))
  return id
}

/** Папка игры для сборки: у каждой модовой сборки — своя, чтобы моды не смешивались. */
export function instanceDir(dirs, profile) {
  if (profile.pack) return path.join(dirs.root, 'instances', profile.pack)
  if (!profile.loader || profile.loader === 'vanilla') return dirs.game
  return path.join(dirs.root, 'instances', `${profile.mc}-${profile.loader}`)
}

/** Готовит версию для профиля и возвращает { versionId, gameDir }. */
export async function prepareProfile(dirs, profile, onProgress, onLog) {
  let versionId = profile.mc
  if (profile.loader === 'fabric') versionId = await installFabric(dirs, profile.mc, onProgress)
  else if (profile.loader === 'forge') versionId = await installForge(dirs, profile.mc, onProgress, onLog)
  return { versionId, gameDir: instanceDir(dirs, profile) }
}
