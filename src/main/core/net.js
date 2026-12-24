import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { version } from '../../../package.json'
import { t } from '../../shared/i18n/index.js'

export const UA = `teaming-launcher/${version} (Minecraft community launcher)`
const TIMEOUT = 20000 // столько ждём ответа, а при скачивании — следующих байтов

/** «fetch failed» и тайм-аут → понятный текст; остальные ошибки как есть. */
function netError(e, url) {
  if (e?.name !== 'TimeoutError' && !(e instanceof TypeError && /fetch failed|terminated/.test(e.message))) return e
  const err = new Error(t("Нет связи с {0} — проверь интернет", [new URL(url).hostname]), { cause: e })
  err.code = 'NETWORK'
  return err
}
/** Ответ 4xx от повтора не изменится (кроме «слишком много запросов»). */
const final = (status) => status >= 400 && status < 500 && status !== 429 && status !== 408
const httpError = (res, url) => Object.assign(new Error(`HTTP ${res.status} — ${url}`), final(res.status) ? { status: res.status } : { code: 'NETWORK' })

export async function fetchJson(url, tries = 3, headers = {}) {
  let err
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, ...headers }, signal: AbortSignal.timeout(TIMEOUT) })
      if (!res.ok) throw httpError(res, url)
      return await res.json()
    } catch (e) {
      err = e
      if (e.status || e.name === 'TimeoutError') break
      if (i < tries - 1) await wait(400 * (i + 1))
    }
  }
  throw netError(err, url)
}

export async function postJson(url, body, headers = {}) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'User-Agent': UA, 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT * 2)
  }).catch((e) => {
    throw netError(e, url)
  })
  if (!res.ok) throw httpError(res, url)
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
    // замолчавший сервер не должен вешать запуск: нет новых байтов — обрываем и пробуем снова
    const ctl = new AbortController()
    const stall = setTimeout(() => ctl.abort(new DOMException('stalled', 'TimeoutError')), TIMEOUT)
    let got = 0
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: ctl.signal })
      if (!res.ok || !res.body) throw httpError(res, url)
      const hash = crypto.createHash('sha1')
      const meter = new Transform({
        transform(chunk, _enc, cb) {
          stall.refresh()
          hash.update(chunk)
          got += chunk.length
          onBytes?.(chunk.length)
          cb(null, chunk)
        }
      })
      await pipeline(Readable.fromWeb(res.body), meter, fs.createWriteStream(tmp))
      if (sha1 && hash.digest('hex') !== sha1) throw new Error(t("SHA1 не совпал: {0}", [path.basename(dest)]))
      await fsp.rename(tmp, dest)
      return
    } catch (e) {
      err = e
      onBytes?.(-got) // эти байты придётся качать заново
      await fsp.rm(tmp, { force: true }).catch(() => {})
      if (e.status) break
      if (i < tries - 1) await wait(500 * (i + 1))
    } finally {
      clearTimeout(stall)
    }
  }
  throw netError(err, url)
}

/**
 * Качает список задач {url, path, sha1, size} пулом воркеров.
 * Уже готовые файлы пропускаются. onProgress({done,total,bytes,totalBytes}).
 */
export async function downloadAll(tasks, onProgress, limit = 24) {
  // один файл может встретиться дважды (одинаковые ресурсы игры) — качаем его один раз
  const uniq = [...new Map(tasks.map((x) => [x.path, x])).values()]
  const ready = await Promise.all(uniq.map((x) => fileReady(x.path, x.size)))
  const pending = uniq.filter((_, i) => !ready[i])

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
  let failed = null
  const worker = async () => {
    while (!failed && idx < pending.length) {
      const t = pending[idx++]
      try {
        await download(t.url, t.path, {
          sha1: t.sha1,
          onBytes: (n) => {
            bytes += n
            report()
          }
        })
      } catch (e) {
        failed ||= e
        return
      }
      done++
      report()
    }
  }
  // при ошибке ждём остальных: иначе повторный запуск качал бы те же файлы параллельно с ними
  await Promise.all(Array.from({ length: Math.min(limit, total) }, worker))
  if (failed) throw failed
  report(true)
  return total
}
