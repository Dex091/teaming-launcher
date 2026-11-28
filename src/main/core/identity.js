import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { t } from '../../shared/i18n/index.js'

/*
 * Ключ игрока (Ed25519) — им мод Teaming Guard подписывает вход на сервер, а сервер привязывает к нему ник.
 *
 * Два режима:
 *  • «этот компьютер» — случайный ключ, создаётся при первом запуске (как раньше);
 *  • «пароль» — ключ вычисляется из ника и пароля (scrypt), поэтому на любом компьютере получается один и тот же.
 *    Сам пароль нигде не хранится: на диске лежит только вычисленный ключ, чтобы не вводить пароль каждый раз.
 *
 * Файлы в .teaming/identity/:
 *   teaming-key.txt   — текущий ключ: строка 1 — приватный PKCS8 (base64), строка 2 — публичный SPKI (base64)
 *   previous-key.txt  — прежний ключ этого компьютера: им подтверждаем серверу смену привязки на пароль
 *   account.json      — { mode: 'device' | 'password', nick }
 */

const PKCS8_ED25519 = Buffer.from('302e020100300506032b657004220420', 'hex')

const paths = (dirs) => {
  const dir = path.join(dirs.root, 'identity')
  return { dir, key: path.join(dir, 'teaming-key.txt'), prev: path.join(dir, 'previous-key.txt'), account: path.join(dir, 'account.json') }
}

const readKey = (file) => {
  try {
    const [priv, pub] = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/)
    return priv && pub ? { priv, pub } : null
  } catch {
    return null
  }
}

const writeKey = (file, privateKey) => {
  const priv = privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64')
  const pub = crypto.createPublicKey(privateKey).export({ type: 'spki', format: 'der' }).toString('base64')
  fs.writeFileSync(file, `${priv}\n${pub}\n`, { mode: 0o600 })
  return pub
}

export function readAccount(dirs) {
  try {
    return JSON.parse(fs.readFileSync(paths(dirs).account, 'utf8'))
  } catch {
    return { mode: 'device' }
  }
}

/** Ключ «этого компьютера» — создаётся, если ключа ещё нет (и вход не по паролю). */
export function ensureIdentity(dirs) {
  const p = paths(dirs)
  const k = readKey(p.key)
  if (k) return { file: p.key, publicKey: k.pub }
  fs.mkdirSync(p.dir, { recursive: true })
  const pub = writeKey(p.key, crypto.generateKeyPairSync('ed25519').privateKey)
  return { file: p.key, publicKey: pub }
}

/** Что передать игре: текущий ключ и (если есть) прежний — для перепривязки ника. */
export function identityFiles(dirs) {
  const p = paths(dirs)
  return { key: readKey(p.key) ? p.key : null, prev: readKey(p.prev) ? p.prev : null }
}

const WEAK = new Set(['12345678', '123456789', '1234567890', 'password', 'password1', 'qwerty123', 'qwertyui', '11111111', '00000000', 'minecraft', 'teaming123', 'iloveyou', "йцукенгш"])

/** Проверка пароля: null — подходит, иначе текст причины. */
export function passwordProblem(nick, password) {
  const pw = String(password || '')
  if (pw.length < 8) return t("Пароль — минимум 8 символов")
  if (pw.length > 128) return t("Слишком длинный пароль")
  if (/^(.)\1+$/.test(pw)) return t("Пароль из одного повторяющегося символа слишком простой")
  if (WEAK.has(pw.toLowerCase())) return t("Этот пароль слишком простой — его подберут первым")
  if (nick && pw.toLowerCase().includes(String(nick).toLowerCase())) return t("Пароль не должен содержать ник")
  return null
}

/** Ключ из ника и пароля: одинаковый на любом компьютере. */
function derive(nick, password) {
  const salt = 'teaming-guard:v1:' + String(nick).toLowerCase()
  const seed = crypto.scryptSync(String(password).normalize('NFKC'), salt, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 128 * 1024 * 1024 })
  return crypto.createPrivateKey({ key: Buffer.concat([PKCS8_ED25519, seed]), format: 'der', type: 'pkcs8' })
}

/**
 * Включить вход по паролю. Прежний ключ этого компьютера сохраняется как previous-key —
 * при следующем входе сервер увидит его подпись и сам перепривяжет ник к паролю.
 */
export function setPassword(dirs, nick, password) {
  const problem = passwordProblem(nick, password)
  if (problem) throw new Error(problem)
  const p = paths(dirs)
  fs.mkdirSync(p.dir, { recursive: true })
  const cur = readKey(p.key)
  const next = derive(nick, password)
  const nextPub = crypto.createPublicKey(next).export({ type: 'spki', format: 'der' }).toString('base64')
  // прежний ключ = тот, к которому ник привязан сейчас (ключ компьютера или старый пароль) — им подтверждаем смену.
  // Тот же пароль ввели повторно — прежний не трогаем.
  if (cur && cur.pub !== nextPub) fs.writeFileSync(p.prev, `${cur.priv}\n${cur.pub}\n`, { mode: 0o600 })
  const pub = writeKey(p.key, next)
  fs.writeFileSync(p.account, JSON.stringify({ mode: 'password', nick: String(nick), since: new Date().toISOString() }, null, 2))
  return { mode: 'password', nick, publicKey: pub }
}

/** Выйти на этом компьютере: стираем ключи. Чтобы снова зайти на сервер — ввести пароль. */
export function logout(dirs) {
  const p = paths(dirs)
  const acc = readAccount(dirs)
  for (const f of [p.key, p.prev]) fs.rmSync(f, { force: true })
  fs.writeFileSync(p.account, JSON.stringify({ mode: 'password', nick: acc.nick || '', loggedOut: true }, null, 2))
}

/**
 * Состояние для интерфейса и проверки перед запуском.
 * needPassword — вход по паролю включён, но для этого ника на компьютере нет ключа (вышел или сменил ник).
 */
export function authStatus(dirs, nick) {
  const acc = readAccount(dirs)
  const p = paths(dirs)
  if (acc.mode !== 'password') return { mode: 'device', nick }
  const same = String(acc.nick || '').toLowerCase() === String(nick || '').toLowerCase()
  return { mode: 'password', nick: acc.nick, needPassword: acc.loggedOut || !same || !readKey(p.key) }
}
