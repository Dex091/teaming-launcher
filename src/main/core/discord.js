import net from 'node:net'

/**
 * Статус в Discord («Играет в Teaming Launcher») через локальный канал Discord IPC — без библиотек.
 * Discord не запущен — тихо пробуем снова раз в 20 с.
 */
const CLIENT_ID = '1577308166847205376'
const LOGO = 'https://raw.githubusercontent.com/Dex091/teaming-launcher/main/build/icon.png'

let sock = null
let ready = false
let activity = null
let retry = null
let started = false

const pipe = (i) =>
  process.platform === 'win32' ? `\\\\?\\pipe\\discord-ipc-${i}` : `${process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || '/tmp'}/discord-ipc-${i}`

function frame(op, data) {
  const json = Buffer.from(JSON.stringify(data))
  const head = Buffer.alloc(8)
  head.writeInt32LE(op, 0)
  head.writeInt32LE(json.length, 4)
  return Buffer.concat([head, json])
}

function push() {
  if (!ready || !sock) return
  const a = activity && { ...activity, assets: { large_image: LOGO, large_text: 'Teaming' }, instance: false }
  sock.write(frame(1, { cmd: 'SET_ACTIVITY', args: { pid: process.pid, activity: a }, nonce: String(Date.now()) }))
}

function connect(i = 0) {
  clearTimeout(retry)
  if (i > 9) {
    retry = setTimeout(connect, 20000)
    return
  }
  const s = net.createConnection(pipe(i))
  s.once('connect', () => {
    sock = s
    s.write(frame(0, { v: 1, client_id: CLIENT_ID }))
  })
  // первый ответ Discord — READY: теперь можно ставить статус
  s.on('data', () => {
    if (!ready) {
      ready = true
      push()
    }
  })
  s.on('error', () => s.destroy())
  s.once('close', () => {
    if (sock !== s) return connect(i + 1) // этот номер канала занят или его нет — следующий
    sock = null
    ready = false
    retry = setTimeout(connect, 20000)
  })
}

/** { details, state?, timestamps? } или null — убрать статус. */
export function setPresence(a) {
  activity = a
  if (!started) {
    started = true
    connect()
  }
  push()
}
