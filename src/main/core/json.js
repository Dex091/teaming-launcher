import fsp from 'node:fs/promises'
import path from 'node:path'

const queues = new Map()

/**
 * Пишет JSON через временный файл: если лаунчер закроют посреди записи, прежний файл останется целым.
 * Записи одного файла идут по очереди — последняя всегда побеждает.
 */
export function writeJson(file, data) {
  const text = JSON.stringify(data, null, 2)
  const run = (queues.get(file) || Promise.resolve()).then(async () => {
    await fsp.mkdir(path.dirname(file), { recursive: true })
    const tmp = file + '.tmp'
    await fsp.writeFile(tmp, text)
    // антивирус иногда держит файл открытым — тогда пишем поверх, как обычно
    await fsp.rename(tmp, file).catch(async () => {
      await fsp.writeFile(file, text)
      await fsp.rm(tmp, { force: true }).catch(() => {})
    })
  })
  const settled = run.catch(() => {})
  queues.set(file, settled)
  settled.then(() => queues.get(file) === settled && queues.delete(file))
  return run
}
