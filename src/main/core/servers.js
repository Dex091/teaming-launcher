import fsp from 'node:fs/promises'
import path from 'node:path'

/*
 * servers.dat — список «Сетевая игра» в Minecraft (несжатый NBT).
 * Лаунчер перед каждым запуском ставит наш сервер первым в списке; серверы игрока не трогает.
 * Ниже — маленький читатель/писатель NBT ровно на то, что встречается в этом файле.
 */

const T = { END: 0, BYTE: 1, SHORT: 2, INT: 3, LONG: 4, FLOAT: 5, DOUBLE: 6, BYTES: 7, STRING: 8, LIST: 9, COMPOUND: 10, INTS: 11, LONGS: 12 }

function reader(buf) {
  let o = 0
  const str = () => {
    const n = buf.readUInt16BE(o)
    o += 2
    const s = buf.toString('utf8', o, o + n)
    o += n
    return s
  }
  const payload = (t) => {
    switch (t) {
      case T.BYTE: return buf.readInt8(o++)
      case T.SHORT: { const v = buf.readInt16BE(o); o += 2; return v }
      case T.INT: { const v = buf.readInt32BE(o); o += 4; return v }
      case T.LONG: { const v = buf.readBigInt64BE(o); o += 8; return v }
      case T.FLOAT: { const v = buf.readFloatBE(o); o += 4; return v }
      case T.DOUBLE: { const v = buf.readDoubleBE(o); o += 8; return v }
      case T.BYTES: { const n = buf.readInt32BE(o); o += 4; const v = buf.subarray(o, o + n); o += n; return Buffer.from(v) }
      case T.STRING: return str()
      case T.LIST: {
        const et = buf.readInt8(o++)
        const n = buf.readInt32BE(o)
        o += 4
        const items = []
        for (let i = 0; i < n; i++) items.push(payload(et))
        return { et, items }
      }
      case T.COMPOUND: {
        const out = []
        for (;;) {
          const ct = buf.readInt8(o++)
          if (ct === T.END) return out
          const name = str()
          out.push({ t: ct, name, v: payload(ct) })
        }
      }
      case T.INTS: { const n = buf.readInt32BE(o); o += 4; const a = []; for (let i = 0; i < n; i++, o += 4) a.push(buf.readInt32BE(o)); return a }
      case T.LONGS: { const n = buf.readInt32BE(o); o += 4; const a = []; for (let i = 0; i < n; i++, o += 8) a.push(buf.readBigInt64BE(o)); return a }
      default: throw new Error('NBT: неизвестный тип ' + t)
    }
  }
  const rootType = buf.readInt8(o++)
  if (rootType !== T.COMPOUND) throw new Error('servers.dat: корень не compound')
  const rootName = str()
  return { rootName, root: payload(T.COMPOUND) }
}

function writer() {
  const parts = []
  const u8 = (v) => parts.push(Buffer.from([v & 0xff]))
  const str = (s) => {
    const b = Buffer.from(s, 'utf8')
    const h = Buffer.alloc(2)
    h.writeUInt16BE(b.length)
    parts.push(h, b)
  }
  const num = (size, fn, v) => {
    const b = Buffer.alloc(size)
    b[fn](v)
    parts.push(b)
  }
  const payload = (t, v) => {
    switch (t) {
      case T.BYTE: return num(1, 'writeInt8', v)
      case T.SHORT: return num(2, 'writeInt16BE', v)
      case T.INT: return num(4, 'writeInt32BE', v)
      case T.LONG: return num(8, 'writeBigInt64BE', v)
      case T.FLOAT: return num(4, 'writeFloatBE', v)
      case T.DOUBLE: return num(8, 'writeDoubleBE', v)
      case T.BYTES: num(4, 'writeInt32BE', v.length); return parts.push(v)
      case T.STRING: return str(v)
      case T.LIST: u8(v.et); num(4, 'writeInt32BE', v.items.length); return v.items.forEach((x) => payload(v.et, x))
      case T.COMPOUND: for (const e of v) { u8(e.t); str(e.name); payload(e.t, e.v) } return u8(T.END)
      case T.INTS: num(4, 'writeInt32BE', v.length); return v.forEach((x) => num(4, 'writeInt32BE', x))
      case T.LONGS: num(4, 'writeInt32BE', v.length); return v.forEach((x) => num(8, 'writeBigInt64BE', x))
    }
  }
  return { payload, u8, str, done: () => Buffer.concat(parts) }
}

const field = (c, name) => c.find((e) => e.name === name)?.v

/** Ставит сервер сообщества первым в «Сетевой игре». Ошибки не роняют запуск игры. */
export async function ensureServerEntry(gameDir, server) {
  if (!server?.address) return false
  const file = path.join(gameDir, 'servers.dat')
  const ip = server.port && server.port !== 25565 ? `${server.address}:${server.port}` : server.address
  let doc = { rootName: '', root: [{ t: T.LIST, name: 'servers', v: { et: T.COMPOUND, items: [] } }] }
  try {
    doc = reader(await fsp.readFile(file))
  } catch (e) {
    if (e.code !== 'ENOENT') return false // файл есть, но не читается — лучше не трогать
  }
  let list = doc.root.find((e) => e.name === 'servers' && e.t === T.LIST)
  if (!list) doc.root.push((list = { t: T.LIST, name: 'servers', v: { et: T.COMPOUND, items: [] } }))
  if (list.v.et !== T.COMPOUND) list.v = { et: T.COMPOUND, items: [] }
  const items = list.v.items
  const same = (c) => String(field(c, 'ip') || '').toLowerCase().replace(/:25565$/, '') === ip.toLowerCase().replace(/:25565$/, '')
  const at = items.findIndex(same)
  const name = server.name || 'Teaming'
  if (at === 0) {
    // уже первый — но Minecraft мог записать его сам при быстром входе как скрытый «Minecraft Server»
    const e = items[0]
    const hidden = e.find((x) => x.name === 'hidden')
    const nm = e.find((x) => x.name === 'name')
    const needUnhide = hidden && hidden.v !== 0
    const needName = !nm || nm.v === 'Minecraft Server'
    if (!needUnhide && !needName) return false
    if (needUnhide) hidden.v = 0
    if (needName) nm ? (nm.v = name) : e.unshift({ t: T.STRING, name: 'name', v: name })
  } else {
    const entry = at > 0 ? items.splice(at, 1)[0] : [
      { t: T.STRING, name: 'name', v: name },
      { t: T.STRING, name: 'ip', v: ip },
      { t: T.BYTE, name: 'acceptTextures', v: 1 }
    ]
    // скрытую запись (её Minecraft создаёт сам при быстром входе) делаем видимой
    const hidden = entry.find((x) => x.name === 'hidden')
    if (hidden) hidden.v = 0
    const nm = entry.find((x) => x.name === 'name')
    if (nm && nm.v === 'Minecraft Server') nm.v = name
    items.unshift(entry)
  }
  const w = writer()
  w.u8(T.COMPOUND)
  w.str(doc.rootName)
  w.payload(T.COMPOUND, doc.root)
  await fsp.mkdir(gameDir, { recursive: true })
  await fsp.writeFile(file, w.done())
  return true
}

export { reader as readNbt }
