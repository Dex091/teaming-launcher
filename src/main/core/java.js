import fsp from 'node:fs/promises'
import path from 'node:path'
import { fetchJson, downloadAll, fileReady } from './net.js'
import { t } from '../../shared/i18n/index.js'

const ALL =
  'https://launchermeta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json'

function platformKey() {
  const { platform, arch } = process
  if (platform === 'win32') return arch === 'arm64' ? 'windows-arm64' : arch === 'ia32' ? 'windows-x86' : 'windows-x64'
  if (platform === 'darwin') return arch === 'arm64' ? 'mac-os-arm64' : 'mac-os'
  return arch === 'ia32' ? 'linux-i386' : 'linux'
}

/** Скачивает официальную Java от Mojang нужной версии и возвращает путь к java. */
export async function ensureJava(dirs, component, onProgress) {
  const root = path.join(dirs.runtime, component)
  const exe = path.join(root, 'bin', process.platform === 'win32' ? 'java.exe' : 'java')
  const marker = path.join(root, '.runtime-ok')
  const legacyMarker = path.join(root, '.nova-ok')
  if (((await fileReady(marker)) || (await fileReady(legacyMarker))) && (await fileReady(exe))) return exe

  onProgress({ stage: 'java', text: t("Подбираю Java ({0})", [component]) })
  const all = await fetchJson(ALL)
  const entry = all[platformKey()]?.[component]?.[0]
  if (!entry) throw new Error(t("Mojang не даёт Java «{0}» для этой системы", [component]))
  const manifest = await fetchJson(entry.manifest.url)

  const tasks = []
  for (const [rel, f] of Object.entries(manifest.files)) {
    const p = path.join(root, rel)
    if (f.type === 'directory') await fsp.mkdir(p, { recursive: true })
    else if (f.type === 'file') {
      const raw = f.downloads.raw
      tasks.push({ url: raw.url, path: p, sha1: raw.sha1, size: raw.size, exec: f.executable })
    }
  }
  await downloadAll(tasks, (p) =>
    onProgress({ stage: 'java', text: t("Загрузка Java · {0}/{1}", [p.done, p.total]), ...p })
  )
  if (process.platform !== 'win32') {
    for (const t of tasks) if (t.exec) await fsp.chmod(t.path, 0o755)
  }
  await fsp.writeFile(marker, entry.version?.name || 'ok')
  return exe
}
