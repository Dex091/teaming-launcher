import net from 'node:net'
import dns from 'node:dns/promises'
import { t } from '../../shared/i18n/index.js'

function varint(n) {
  const out = []
  do {
    let b = n & 0x7f
    n >>>= 7
    if (n) b |= 0x80
    out.push(b)
  } while (n)
  return Buffer.from(out)
}

function readVarint(buf, off) {
  let val = 0
  let shift = 0
  let i = off
  while (true) {
    if (i >= buf.length) return null
    const b = buf[i++]
    val |= (b & 0x7f) << shift
    if (!(b & 0x80)) return { val, size: i - off }
    shift += 7
    if (shift > 35) throw new Error('bad varint')
  }
}

async function resolve(host, port) {
  if (port !== 25565 || net.isIP(host)) return { host, port }
  try {
    const [srv] = await dns.resolveSrv(`_minecraft._tcp.${host}`)
    if (srv) return { host: srv.name, port: srv.port }
  } catch {}
  return { host, port }
}

/** Server List Ping: MOTD, онлайн, иконка, пинг. */
export async function pingServer(address, port = 25565, timeout = 5000) {
  const target = await resolve(address, port)
  return new Promise((ok, fail) => {
    const sock = net.connect(target)
    let buf = Buffer.alloc(0)
    let sentAt = 0
    sock.setTimeout(timeout, () => {
      sock.destroy()
      fail(new Error(t("Сервер не отвечает")))
    })
    sock.on('error', () => fail(new Error(t("Сервер не отвечает"))))
    sock.on('close', () => fail(new Error(t("Сервер не отвечает")))) // закрыл соединение, не ответив (если уже ответил — ничего не меняет)
    sock.on('connect', () => {
      const host = Buffer.from(address, 'utf8')
      const p = Buffer.alloc(2)
      p.writeUInt16BE(port)
      const hs = Buffer.concat([varint(0), varint(767), varint(host.length), host, p, varint(1)])
      sentAt = Date.now()
      sock.write(Buffer.concat([varint(hs.length), hs, Buffer.from([1, 0])]))
    })
    sock.on('data', (d) => {
      try {
        buf = Buffer.concat([buf, d])
        const len = readVarint(buf, 0)
        if (!len || buf.length < len.size + len.val) return
        const latency = Date.now() - sentAt
        let off = len.size
        off += readVarint(buf, off).size // packet id
        const strLen = readVarint(buf, off)
        off += strLen.size
        const json = JSON.parse(buf.subarray(off, off + strLen.val).toString('utf8'))
        // пока сервер запускается, players в ответе может не быть
        ok({ ...json, players: { online: 0, max: 0, ...json.players }, latency })
      } catch {
        fail(new Error(t("Сервер ответил непонятно")))
      }
      sock.destroy()
    })
  })
}
