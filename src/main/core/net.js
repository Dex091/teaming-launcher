import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { t } from '../../shared/i18n/index.js'

export const UA = 'teaming-launcher/0.1.6 (Minecraft community launcher)'

export async function fetchJson(url, tries = 3, headers = {}) {
  let err
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, ...headers } })
      if (res.status === 404 || res.status === 403) {
        const e = new Error(`HTTP ${res.status} — ${url}`)
        e.status = res.status
        throw e
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} — ${url}`)
      return await res.json()
    } catch (e) {
      err = e
      if (e.status) break
      await wait(400 * (i + 1))
    }
  }
  throw err
}

export async function postJson(url, body, headers = {}) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'User-Agent': UA, 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
    body: JSON.stringify(body)
  })
  if (!res.ok) {
    const e = new Error(`HTTP ${res.status} — ${url}`)
    e.status = res.status
    throw e
  }
  return res.json()
}

export function wait(ms) {
  return new Promise((r) => setTimeout(r, ms))
}

export async function sha1File(file) {
  const hash = crypto.createHash('sha1')
  await pipeline(fs.createReadStream(file), hash)
  return hash.digest('hex')
}

/** Быстрая проверка: файл существует и (если известен) совпадает размер. */
export async function fileReady(file, size) {
  try {
    const st = await fsp.stat(file)
    return size == null || st.size === size
  } catch {
    return false
  }
}

/** Скачивает файл через .part с проверкой SHA1, ретраями и счётчиком байтов. */
export async function download(url, dest, { sha1, onBytes } = {}, tries = 4) {
  await fsp.mkdir(path.dirname(dest), { recursive: true })
  const tmp = dest + '.part'
  let err
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA } })
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} — ${url}`)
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
      if (sha1 && got !== sha1) throw new Error(t("SHA1 не совпал: {0}", [path.basename(dest)]))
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
 * Качает список задач {url, path, sha1, size} пулом воркеров.
 * Уже готовые файлы пропускаются. onProgress({done,total,bytes,totalBytes}).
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
