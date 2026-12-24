import fsp from 'node:fs/promises'
import path from 'node:path'
import { spawn } from 'node:child_process'
import AdmZip from 'adm-zip'
import { fetchJson, download, fileReady } from './net.js'
import { resolveVersion, installedVersions } from './versions.js'
import { ensureJava } from './java.js'
import { t } from '../../shared/i18n/index.js'

const FABRIC = 'https://meta.fabricmc.net/v2'
const QUILT = 'https://meta.quiltmc.org/v3'
const FORGE_PROMOS = 'https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json'
const FORGE_MAVEN = 'https://maven.minecraftforge.net/net/minecraftforge/forge'
const NEO_MAVEN = 'https://maven.neoforged.net/releases/net/neoforged/neoforge'
const NEO_LIST = 'https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge'

export const LOADERS = ['vanilla', 'fabric', 'forge', 'neoforge', 'quilt']

/** Версия NeoForge → версия Minecraft: 21.1.77 → 1.21.1, 21.0.5 → 1.21, 26.3.0.118 → 26.3, 26.1.2.5 → 26.1.2. */
export function neoMc(v) {
  if (/[a-z-]/i.test(v)) return null // беты и снапшоты
  const p = v.split('.')
  if (p.length === 4) return p[2] === '0' ? `${p[0]}.${p[1]}` : `${p[0]}.${p[1]}.${p[2]}`
  if (p.length === 3) return p[1] === '0' ? `1.${p[0]}` : `1.${p[0]}.${p[1]}`
  return null
}
console.assert(neoMc('21.1.77') === '1.21.1' && neoMc('21.0.5') === '1.21' && neoMc('26.3.0.118') === '26.3' && neoMc('26.1.2.5') === '26.1.2' && !neoMc('21.1.1-beta'), 'neoMc')

const verCmp = (a, b) => {
  const x = a.split(/[.+]/).map((n) => parseInt(n) || 0)
  const y = b.split(/[.+]/).map((n) => parseInt(n) || 0)
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0)
  return 0
}

let cache = null
let neoCache = null
const neoVersions = async () => (neoCache ||= (await fetchJson(NEO_LIST)).versions.filter((v) => neoMc(v)))

/** Какие версии Minecraft поддерживают загрузчики модов. */
export async function loaderSupport() {
  if (cache) return cache
  const [fab, forge, quilt, neo] = await Promise.allSettled([
    fetchJson(`${FABRIC}/versions/game`),
    fetchJson(FORGE_PROMOS),
    fetchJson(`${QUILT}/versions/game`),
    neoVersions()
  ])
  const ok = (r, f) => (r.status === 'fulfilled' ? f(r.value) : [])
  const res = {
    fabric: ok(fab, (v) => v.map((g) => g.version)),
    forge: ok(forge, (v) => [...new Set(Object.keys(v.promos).map((k) => k.replace(/-(latest|recommended)$/, '')))]),
    quilt: ok(quilt, (v) => v.map((g) => g.version)),
    neoforge: ok(neo, (v) => [...new Set(v.map(neoMc))])
  }
  if (Object.values(res).every((l) => l.length)) cache = res
  return res
}

/** Fabric и Quilt: профиль версии берётся готовым из их meta-API. */
async function installMeta(dirs, mc, onProgress, { base, name, prefix }) {
  onProgress({ stage: 'loader', text: t("Подбираю {0} для {1}", [name, mc]) })
  const loaders = await fetchJson(`${base}/versions/loader/${mc}`)
  if (!loaders.length) throw new Error(t("{0} не поддерживает {1}", [name, mc]))
  // у Fabric есть флаг stable; у Quilt стабильные — без «-beta»
  const stable = loaders.filter((l) => l.loader.stable ?? !l.loader.version.includes('-'))
  const pick = (stable.length ? stable : loaders).map((l) => l.loader.version).sort(verCmp).at(-1)
  const id = `${prefix}-${pick}-${mc}`
  const file = path.join(dirs.versions, id, id + '.json')
  if (!(await fileReady(file))) {
    const prof = await fetchJson(`${base}/versions/loader/${mc}/${pick}/profile/json`)
    prof.id = id
    await fsp.mkdir(path.dirname(file), { recursive: true })
    await fsp.writeFile(file, JSON.stringify(prof, null, 2))
  }
  return id
}
export const installFabric = (dirs, mc, onProgress) => installMeta(dirs, mc, onProgress, { base: FABRIC, name: 'Fabric', prefix: 'fabric-loader' })
const installQuilt = (dirs, mc, onProgress) => installMeta(dirs, mc, onProgress, { base: QUILT, name: 'Quilt', prefix: 'quilt-loader' })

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

/** Уже установленный загрузчик для версии игры (самый свежий) — чтобы играть без интернета. */
export async function installedLoader(dirs, { mc, loader }) {
  const version = {
    fabric: (id) => id.startsWith('fabric-loader-') && id.endsWith('-' + mc) && id.slice(14, -mc.length - 1),
    quilt: (id) => id.startsWith('quilt-loader-') && id.endsWith('-' + mc) && id.slice(13, -mc.length - 1),
    forge: (id) => id.startsWith(`${mc}-forge-`) && id.slice(mc.length + 7),
    neoforge: (id) => id.startsWith('neoforge-') && neoMc(id.slice(9)) === mc && id.slice(9)
  }[loader]
  const found = (await installedVersions(dirs)).map((id) => ({ id, v: version(id) })).filter((x) => x.v)
  return found.sort((a, b) => verCmp(a.v, b.v)).at(-1)?.id
}

/** Forge и NeoForge: официальный установщик в тихом режиме. */
async function runInstaller(dirs, mc, { name, ver, url, cacheName }, onProgress, onLog) {
  const installer = path.join(dirs.root, 'cache', cacheName)
  if (!(await fileReady(installer))) {
    onProgress({ stage: 'loader', text: t("Скачиваю установщик {0} {1}", [name, ver]) })
    await download(url, installer)
  }
  let zip
  try {
    zip = new AdmZip(installer)
  } catch (e) {
    await fsp.rm(installer, { force: true }) // битый файл — в следующий раз скачаем заново
    throw e
  }
  const entry = zip.getEntry('version.json')
  if (!entry) throw new Error(t("Forge {0} слишком старый — поддерживаются версии с 1.13", [ver]))
  const id = JSON.parse(zip.readAsText(entry)).id
  // метка «установка идёт»: осталась — значит, прошлую установку прервали, и её надо повторить
  const half = path.join(dirs.root, 'cache', cacheName + '.installing')
  if (!(await fileReady(half)) && (await fileReady(path.join(dirs.versions, id, id + '.json')))) return id

  // Java нужной версии + обязательный для установщика launcher_profiles.json
  const vanilla = await resolveVersion(dirs, mc)
  const java = await ensureJava(dirs, vanilla.javaVersion?.component || 'jre-legacy', onProgress)
  const lp = path.join(dirs.root, 'launcher_profiles.json')
  if (!(await fileReady(lp))) await fsp.writeFile(lp, JSON.stringify({ profiles: {} }))

  onProgress({ stage: 'loader', text: t("Устанавливаю {0} {1} — это может занять минуту", [name, ver]) })
  onLog(`[TEAMING] Установка ${name} ${ver}\n`)
  await fsp.writeFile(half, '')
  await run(java, ['-jar', installer, '--installClient', dirs.root], dirs.root, onLog)
  if (!(await fileReady(path.join(dirs.versions, id, id + '.json')))) throw new Error(t("{0} не установился — подробности в консоли", [name]))
  await fsp.rm(half, { force: true })
  return id
}

/** Ставит Forge (рекомендованную сборку). */
export async function installForge(dirs, mc, onProgress, onLog = () => {}) {
  onProgress({ stage: 'loader', text: t("Подбираю {0} для {1}", ['Forge', mc]) })
  const { promos } = await fetchJson(FORGE_PROMOS)
  const fv = promos[`${mc}-recommended`] || promos[`${mc}-latest`]
  if (!fv) throw new Error(t("{0} не поддерживает {1}", ['Forge', mc]))
  const full = `${mc}-${fv}`
  return runInstaller(dirs, mc, { name: 'Forge', ver: fv, url: `${FORGE_MAVEN}/${full}/forge-${full}-installer.jar`, cacheName: `forge-${full}-installer.jar` }, onProgress, onLog)
}

/** Ставит указанную в сборке версию NeoForge или свежий релиз для этой версии игры. */
async function installNeoForge(dirs, mc, onProgress, onLog = () => {}, loaderVersion) {
  let nv = loaderVersion
  if (nv == null) {
    onProgress({ stage: 'loader', text: t("Подбираю {0} для {1}", ['NeoForge', mc]) })
    nv = (await neoVersions()).filter((v) => neoMc(v) === mc).sort(verCmp).at(-1)
    if (!nv) throw new Error(t("{0} не поддерживает {1}", ['NeoForge', mc]))
  } else if (typeof nv !== 'string' || !/^\d+(?:\.\d+){2,3}$/.test(nv) || neoMc(nv) !== mc) {
    throw new Error(t("Версия NeoForge {0} несовместима с Minecraft {1}", [nv, mc]))
  }
  return runInstaller(dirs, mc, { name: 'NeoForge', ver: nv, url: `${NEO_MAVEN}/${nv}/neoforge-${nv}-installer.jar`, cacheName: `neoforge-${nv}-installer.jar` }, onProgress, onLog)
}

/** Папка игры для сборки: у каждой модовой сборки — своя, чтобы моды не смешивались. */
export function instanceDir(dirs, profile) {
  if (profile.pack) return path.join(dirs.root, 'instances', profile.pack)
  if (profile.inst) return path.join(dirs.root, 'instances', profile.inst)
  if (!profile.loader || profile.loader === 'vanilla') return dirs.game
  return path.join(dirs.root, 'instances', `${profile.mc}-${profile.loader}`)
}

/** Готовит версию для профиля и возвращает { versionId, gameDir }. */
export async function prepareProfile(dirs, profile, onProgress, onLog) {
  let versionId = profile.mc
  try {
    versionId = await installLoader(dirs, profile, onProgress, onLog)
  } catch (e) {
    // нет сети — играем с тем загрузчиком, что уже стоит
    const have = e.code === 'NETWORK' && !profile.loaderVersion && (await installedLoader(dirs, profile))
    if (!have) throw e
    onLog?.(`[TEAMING] ${e.message}. Запускаю установленный ${have}\n`)
    versionId = have
  }
  return { versionId, gameDir: instanceDir(dirs, profile) }
}

async function installLoader(dirs, profile, onProgress, onLog) {
  if (profile.loader === 'fabric') return installFabric(dirs, profile.mc, onProgress)
  if (profile.loader === 'quilt') return installQuilt(dirs, profile.mc, onProgress)
  if (profile.loader === 'forge') return installForge(dirs, profile.mc, onProgress, onLog)
  if (profile.loader === 'neoforge') return installNeoForge(dirs, profile.mc, onProgress, onLog, profile.loaderVersion)
  return profile.mc
}
