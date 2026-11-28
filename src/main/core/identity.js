import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

/**
 * Ключ игрока (Ed25519). Создаётся один раз при первом запуске и лежит в .teaming/identity/.
 * Мод Teaming Guard подписывает им вход на сервер: так сервер знает, что игрок зашёл
 * из нашего лаунчера, и привязывает ник к этому ключу — под чужим ником не зайти.
 * Файл: строка 1 — приватный ключ PKCS8 (base64), строка 2 — публичный SPKI (base64).
 */
export function ensureIdentity(dirs) {
  const dir = path.join(dirs.root, 'identity')
  const file = path.join(dir, 'teaming-key.txt')
  try {
    const [priv, pub] = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/)
    if (priv && pub) return { file, publicKey: pub }
  } catch {}
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519')
  const priv = privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64')
  const pub = publicKey.export({ type: 'spki', format: 'der' }).toString('base64')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(file, `${priv}\n${pub}\n`, { mode: 0o600 })
  return { file, publicKey: pub }
}
