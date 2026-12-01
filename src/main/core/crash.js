import fsp from 'node:fs/promises'
import path from 'node:path'

/** Самый свежий файл в папке по шаблону, изменённый не раньше since (мс). */
async function newest(dir, re, since) {
  let best = null
  for (const name of await fsp.readdir(dir).catch(() => [])) {
    if (!re.test(name)) continue
    const st = await fsp.stat(path.join(dir, name)).catch(() => null)
    if (st && st.mtimeMs >= since - 2000 && (!best || st.mtimeMs > best.t)) best = { file: path.join(dir, name), t: st.mtimeMs }
  }
  return best?.file || null
}

/**
 * Почему игра закрылась с ошибкой: отчёт Minecraft (crash-reports), отчёт Java (hs_err_pid*.log)
 * или OutOfMemoryError в logs/latest.log. Возвращает { kind: 'memory' | 'native' | 'crash', cause, file } или null.
 */
export async function findCrash(gameDir, since) {
  const report = await newest(path.join(gameDir, 'crash-reports'), /^crash-.*\.txt$/, since)
  const text = report ? await fsp.readFile(report, 'utf8').catch(() => '') : ''
  // «Watchdog (Client shutdown…)» — игра уже всё сохранила, но долго закрывалась, и сторож Minecraft её добил: это не вылет
  if (report && /Watchdog \(Client shutdown/.test(text)) return { kind: 'slowExit', cause: '', file: report }
  if (report) {
    const desc = /^Description: (.+)$/m.exec(text)?.[1]?.trim() || ''
    const exc = /^([\w.$]+(?:Exception|Error)\b.*)$/m.exec(text)?.[1]?.trim() || ''
    if (/OutOfMemoryError|Java heap space/.test(text.slice(0, 4000))) return { kind: 'memory', cause: exc, file: report }
    return { kind: 'crash', cause: (exc || desc).slice(0, 160), file: report }
  }
  const native = await newest(gameDir, /^hs_err_pid\d+\.log$/, since)
  if (native) return { kind: 'native', cause: '', file: native }
  const log = await newest(path.join(gameDir, 'logs'), /^latest\.log$/, since)
  if (!log) return null
  const tail = (await fsp.readFile(log, 'utf8').catch(() => '')).slice(-200000)
  if (/OutOfMemoryError/.test(tail)) return { kind: 'memory', cause: 'java.lang.OutOfMemoryError', file: log }
  return null
}
