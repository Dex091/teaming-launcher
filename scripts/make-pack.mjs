// Собирает список файлов модпака: node scripts/make-pack.mjs [папка=modpack]
// Кладёшь моды в modpack/mods (и, если нужно, конфиги в modpack/config), запускаешь `npm run pack`,
// коммитишь и пушишь в GitHub — лаунчеры игроков сами докачают изменения.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import AdmZip from 'adm-zip'

const dir = path.resolve(process.argv[2] || 'modpack')
const manifestPath = path.join(dir, 'pack.json')
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
const SKIP = new Set(['pack.json', 'README.md', '.gitkeep', '.DS_Store', 'Thumbs.db'])

function walk(d, out = []) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (SKIP.has(e.name) || e.name.startsWith('.')) continue
    const p = path.join(d, e.name)
    if (e.isDirectory()) walk(p, out)
    else out.push(p)
  }
  return out
}

/** Название и версия мода из самого .jar (Fabric / Quilt / Forge / NeoForge). */
function modInfo(file) {
  try {
    const zip = new AdmZip(file)
    const json = (n) => {
      const e = zip.getEntry(n)
      return e ? JSON.parse(zip.readAsText(e).replace(/^﻿/, '')) : null
    }
    const fabric = json('fabric.mod.json')
    if (fabric) return { title: fabric.name || fabric.id, version: fabric.version, modId: fabric.id }
    const quilt = json('quilt.mod.json')?.quilt_loader
    if (quilt) return { title: quilt.metadata?.name || quilt.id, version: quilt.version, modId: quilt.id }
    for (const n of ['META-INF/neoforge.mods.toml', 'META-INF/mods.toml']) {
      const e = zip.getEntry(n)
      if (!e) continue
      const t = zip.readAsText(e)
      const get = (k) => new RegExp(`^\\s*${k}\\s*=\\s*"([^"]*)"`, 'm').exec(t)?.[1]
      return { title: get('displayName') || get('modId'), version: get('version'), modId: get('modId') }
    }
  } catch {}
  return {}
}

const files = walk(dir)
  .map((abs) => {
    const rel = path.relative(dir, abs).split(path.sep).join('/')
    const buf = fs.readFileSync(abs)
    const f = { path: rel, sha1: crypto.createHash('sha1').update(buf).digest('hex'), size: buf.length }
    if (/^mods\/[^/]+\.jar$/i.test(rel)) {
      const info = modInfo(abs)
      if (info.title) f.title = info.title
      if (info.version && !String(info.version).includes('${')) f.version = info.version
    }
    if (buf.length > 95 * 1024 * 1024) console.warn(`! ${rel} больше 95 МБ — GitHub не примет такой файл`)
    return f
  })
  .sort((a, b) => a.path.localeCompare(b.path))

manifest.files = files
manifest.updated = new Date().toISOString()
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
console.log(`pack.json: ${files.length} файлов (${files.filter((f) => f.path.startsWith('mods/')).length} модов)`)
for (const f of files) console.log(`  ${f.path}${f.title ? `  — ${f.title} ${f.version || ''}` : ''}`)
