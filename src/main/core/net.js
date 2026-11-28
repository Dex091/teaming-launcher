import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'

export const UA = 'teaming-launcher/0.1.4 (Minecraft community launcher)'

export async function fetchJson(url, tries = 3, headers = {}) {
  let err
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, ...headers } })
      if (res.status === 404 || res.status === 403) {
        const e = new Error(`HTTP ${res.status} вЂ” ${url}`)
        e.status = res.status
        throw e
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} вЂ” ${url}`)
      return await res.json()
    } catch (e) {
      err = e
      if (e.status) break
      await wait(400 * (i + 1))
    }
  }
  throw err
}

export function wait(ms) {
  return new Promise((r) => setTimeout(r, ms))
}

export async function sha1File(file) {
  const hash = crypto.createHash('sha1')
  await pipeline(fs.createReadStream(file), hash)
  return hash.digest('hex')
}

/** Р‘С‹СЃС‚СЂР°СЏ РїСЂРѕРІРµСЂРєР°: С„Р°Р№Р» СЃСѓС‰РµСЃС‚РІСѓРµС‚ Рё (РµСЃР»Рё РёР·РІРµСЃС‚РµРЅ) СЃРѕРІРїР°РґР°РµС‚ СЂР°Р·РјРµСЂ. */
export async function fileReady(file, size) {
  try {
    const st = await fsp.stat(file)
    return size == null || st.size === size
  } catch {
    return false
  }
}

/** РЎРєР°С‡РёРІР°РµС‚ С„Р°Р№Р» С‡РµСЂРµР· .part СЃ РїСЂРѕРІРµСЂРєРѕР№ SHA1, СЂРµС‚СЂР°СЏРјРё Рё СЃС‡С‘С‚С‡РёРєРѕРј Р±Р°Р№С‚РѕРІ. */
export async function download(url, dest, { sha1, onBytes } = {}, tries = 4) {
  await fsp.mkdir(path.dirname(dest), { recursive: true })
  const tmp = dest + '.part'
  let err
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA } })
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} вЂ” ${url}`)
      const hash = crypto.createHash('sha1')
      const meter = new Transform({
        transform(chunk, _enc, cb) {
          hash.update(chunk)
          onBytes?.(chunk.length)
          cb(null, chunk)
        }
      })
      await pipeline(Readable.fromWeb(res.body), meter, fs.createWriteStream(tmp))
      const got = hash.digest('hex')
      if (sha1 && got !== sha1) throw new Error(`SHA1 РЅРµ СЃРѕРІРїР°Р»: ${path.basename(dest)}`)
      await fsp.rename(tmp, dest)
      return
    } catch (e) {
      err = e
      await fsp.rm(tmp, { force: true }).catch(() => {})
      await wait(500 * (i + 1))
    }
  }
  throw err
}

/**
 * РљР°С‡Р°РµС‚ СЃРїРёСЃРѕРє Р·Р°РґР°С‡ {url, path, sha1, size} РїСѓР»РѕРј РІРѕСЂРєРµСЂРѕРІ.
 * РЈР¶Рµ РіРѕС‚РѕРІС‹Рµ С„Р°Р№Р»С‹ РїСЂРѕРїСѓСЃРєР°СЋС‚СЃСЏ. onProgress({done,total,bytes,totalBytes}).
 */
export async function downloadAll(tasks, onProgress, limit = 24) {
  const pending = []
  for (const t of tasks) if (!(await fileReady(t.path, t.size))) pending.push(t)

  const total = pending.length
  const totalBytes = pending.reduce((s, t) => s + (t.size || 0), 0)
  let done = 0
  let bytes = 0
  let last = 0
  const report = (force) => {
    const now = Date.now()
    if (force || now - last > 100) {
      last = now
      onProgress?.({ done, total, bytes, totalBytes })
    }
  }
  report(true)

  let idx = 0
  const worker = async () => {
    while (idx < pending.length) {
      const t = pending[idx++]
      await download(t.url, t.path, {
        sha1: t.sha1,
        onBytes: (n) => {
          bytes += n
          report()
        }
      })
      done++
      report()
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, total) }, worker))
  report(true)
  return total
}
