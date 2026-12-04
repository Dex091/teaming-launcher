// Сборка модпака из папки modpack-src/ (как папка игры: mods, config, resourcepacks, shaderpacks, options.txt).
//
//   npm run pack            — собрать modpack/pack.json (и скопировать конфиги в modpack/)
//   npm run pack:publish    — то же + загрузить тяжёлые файлы в GitHub-релиз «modpack-files»
//
// Конфиги и небольшой Teaming Guard лежат прямо в репозитории в modpack/<путь>.
// Тяжёлые (моды .jar, ресурспаки и шейдеры .zip, картинки) — ассетами релиза modpack-files:
// GitHub не принимает в репозиторий файлы больше 100 МБ, а сотни мегабайт модов раздули бы историю.
// Имя ассета = sha1 + расширение, поэтому одинаковые файлы не загружаются дважды.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'
import AdmZip from 'adm-zip'

const root = path.resolve(import.meta.dirname, '..')
const SRC = path.join(root, 'modpack-src')
const OUT = path.join(root, 'modpack')
const brand = JSON.parse(fs.readFileSync(path.join(root, 'brand.config.json'), 'utf8'))
const { owner, repo } = brand.github || {}
const TAG = 'modpack-files'
const publish = process.argv.includes('--publish')

// файлы, которые пишутся только если их ещё нет: это стартовые настройки игрока, дальше они его
const ONCE = new Set(['options.txt'])
const SKIP = /(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini)$/i
const isAsset = (rel, size) =>
  size > 512 * 1024 || (!/^mods\/teaming-guard-[^/]+\.jar$/i.test(rel) && /\.(jar|zip|png|jpg|ogg|mp3)$/i.test(rel))

const meta = JSON.parse(fs.readFileSync(path.join(OUT, 'pack.json'), 'utf8'))

function walk(d, out = []) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name)
    if (e.isDirectory()) walk(p, out)
    else out.push(p)
  }
  return out
}

/** Название и версия мода из самого .jar. */
function modInfo(buf) {
  try {
    const zip = new AdmZip(buf)
    const e = zip.getEntry('fabric.mod.json')
    if (e) {
      const j = JSON.parse(zip.readAsText(e).replace(/^﻿/, '').replace(/[\u0000-\u001f]+/g, ' '))
      return { title: j.name || j.id, version: String(j.version || '').includes('${') ? undefined : j.version, env: j.environment || '*' }
    }
    // NeoForge: первый [[mods]] из neoforge.mods.toml; ${file.jarVersion} — версия из MANIFEST.MF
    const t = zip.getEntry('META-INF/neoforge.mods.toml')
    if (t) {
      const s = zip.readAsText(t)
      const get = (k) => (s.match(new RegExp(`^\\s*${k}\\s*=\\s*["']([^"'\\n]+)["']`, 'm')) || [])[1]
      const mf = zip.getEntry('META-INF/MANIFEST.MF')
      const jarVer = mf && (zip.readAsText(mf).match(/^Implementation-Version:\s*(.+?)\s*$/m) || [])[1]
      const v = get('version') === '${file.jarVersion}' ? jarVer : get('version')
      return { title: get('displayName') || get('modId'), version: v && !v.includes('${') ? v : undefined }
    }
  } catch {}
  return {}
}

if (!fs.existsSync(SRC)) {
  console.error('Нет папки modpack-src/ — положи туда mods, config, resourcepacks, shaderpacks, options.txt')
  process.exit(1)
}

// старые копии конфигов в modpack/ убираем — их место займут текущие
for (const d of fs.readdirSync(OUT, { withFileTypes: true })) if (d.name !== 'pack.json') fs.rmSync(path.join(OUT, d.name), { recursive: true, force: true })

const files = []
const assets = []
for (const abs of walk(SRC)) {
  const rel = path.relative(SRC, abs).split(path.sep).join('/')
  if (SKIP.test(rel)) continue
  const buf = fs.readFileSync(abs)
  const sha1 = crypto.createHash('sha1').update(buf).digest('hex')
  const f = { path: rel, sha1, size: buf.length }
  if (/^mods\/[^/]+\.jar$/i.test(rel)) Object.assign(f, modInfo(buf))
  if (ONCE.has(rel)) f.once = true
  if (isAsset(rel, buf.length)) {
    const name = sha1.slice(0, 20) + path.extname(rel).toLowerCase()
    f.url = `https://github.com/${owner}/${repo}/releases/download/${TAG}/${name}`
    assets.push({ name, abs })
  } else {
    fs.mkdirSync(path.dirname(path.join(OUT, rel)), { recursive: true })
    fs.copyFileSync(abs, path.join(OUT, rel))
  }
  files.push(f)
}
files.sort((a, b) => a.path.localeCompare(b.path))
delete meta.files
fs.writeFileSync(path.join(OUT, 'pack.json'), JSON.stringify({ ...meta, updated: new Date().toISOString(), files }, null, 2) + '\n')

const mb = (n) => (n / 1048576).toFixed(1) + ' МБ'
const total = files.reduce((s, f) => s + f.size, 0)
console.log(`pack.json: ${files.length} файлов, ${mb(total)} — модов ${files.filter((f) => f.path.startsWith('mods/')).length}, ассетов релиза ${assets.length}`)

if (publish) {
  // загрузить в релиз то, чего там ещё нет
  const gh = (...a) => execFileSync('gh', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  try {
    gh('release', 'view', TAG, '--repo', `${owner}/${repo}`)
  } catch {
    gh('release', 'create', TAG, '--repo', `${owner}/${repo}`, '--prerelease', '--title', 'Файлы модпака', '--notes', 'Моды, ресурспаки и шейдеры для «Нашего модпака». Лаунчер качает их сам — вручную скачивать не нужно.')
  }
  const have = new Set(JSON.parse(gh('release', 'view', TAG, '--repo', `${owner}/${repo}`, '--json', 'assets')).assets.map((a) => a.name))
  const todo = [...new Map(assets.filter((a) => !have.has(a.name)).map((a) => [a.name, a])).values()]
  console.log(`в релизе уже ${have.size}, загружаю ${todo.length}`)
  const tmp = fs.mkdtempSync(path.join(root, 'out', 'pack-upload-'))
  try {
    for (let i = 0; i < todo.length; i += 10) {
      const batch = todo.slice(i, i + 10).map((a) => {
        const p = path.join(tmp, a.name)
        fs.copyFileSync(a.abs, p)
        return p
      })
      gh('release', 'upload', TAG, '--repo', `${owner}/${repo}`, ...batch)
      console.log(`  загружено ${Math.min(i + 10, todo.length)}/${todo.length}`)
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}
