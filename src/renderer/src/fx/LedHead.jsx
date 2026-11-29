import { useEffect, useRef } from 'react'

const N = 8

function hashColors(name) {
  // Запасной вариант: симметричный «идентикон» в палитре лаунчера
  let h = 2166136261
  for (const ch of name || '?') h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  const pal = [
    [107, 77, 255],
    [255, 77, 18],
    [169, 210, 242],
    [255, 90, 200]
  ]
  const main = pal[(h >>> 3) % pal.length]
  const out = []
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const sx = x < N / 2 ? x : N - 1 - x
      const bit = (h >>> ((sx * 5 + y * 3) % 31)) & 1
      out.push(bit ? main : [18, 18, 26])
    }
  return out
}

async function loadHead(name) {
  // свой скин из редактора важнее скина по нику
  const own = await window.teaming.skin.get().catch(() => null)
  const url = own?.png || (await window.teaming.skinHead(name))
  if (!url) return hashColors(name)
  const img = new Image()
  img.src = url
  await img.decode()
  const c = document.createElement('canvas')
  c.width = c.height = N
  const x = c.getContext('2d')
  x.imageSmoothingEnabled = false
  if (own?.png) {
    x.drawImage(img, 8, 8, 8, 8, 0, 0, N, N) // лицо
    x.drawImage(img, 40, 8, 8, 8, 0, 0, N, N) // второй слой лица (очки, маска…)
  } else x.drawImage(img, 0, 0, N, N)
  const d = x.getImageData(0, 0, N, N).data
  const out = []
  for (let i = 0; i < N * N; i++) out.push([d[i * 4], d[i * 4 + 1], d[i * 4 + 2]])
  return out
}

/** Голова скина как LED-матрица; при смене ника точки перетекают в новое лицо. */
export default function LedHead({ name, size = 52, busy, skinVer }) {
  const ref = useRef(null)
  const st = useRef({
    cur: Array.from({ length: N * N }, () => [20, 20, 28]),
    from: null,
    to: null,
    start: 0,
    delays: []
  })
  const busyRef = useRef(busy)
  busyRef.current = busy

  useEffect(() => {
    let cancelled = false
    const t = setTimeout(async () => {
      const to = await loadHead(name).catch(() => hashColors(name))
      if (cancelled) return
      const s = st.current
      s.from = s.cur.map((c) => [...c])
      s.to = to
      s.start = performance.now()
      s.delays = s.from.map((_, i) => ((i % N) + Math.floor(i / N)) * 26 + Math.random() * 120)
    }, 350)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [name, skinVer])

  useEffect(() => {
    const c = ref.current
    const dpr = window.devicePixelRatio || 1
    c.width = c.height = size * dpr
    const x = c.getContext('2d')
    const cell = (size * dpr) / N
    let raf = 0
    let drawn = false
    let lastBusy = 0
    let wasBusy = false
    const frame = (now) => {
      raf = requestAnimationFrame(frame)
      const s = st.current
      // рисуем только когда что-то меняется: смена лица (≈1 с) или мерцание во время загрузки (15 кадров/с)
      const animating = s.to && now - s.start < 1200
      const busy = busyRef.current
      const busyEnded = wasBusy && !busy // после загрузки — один кадр без мерцания
      wasBusy = busy
      if (drawn && !animating && !busy && !busyEnded) return
      if (busy && !animating && now - lastBusy < 66) return
      lastBusy = now
      drawn = true
      x.clearRect(0, 0, c.width, c.height)
      for (let i = 0; i < N * N; i++) {
        let scale = 1
        if (s.to) {
          const p = Math.min(1, Math.max(0, (now - s.start - s.delays[i]) / 420))
          const e = 1 - Math.pow(1 - p, 3)
          s.cur[i] = s.from[i].map((v, k) => v + (s.to[i][k] - v) * e)
          scale = 1 - Math.sin(p * Math.PI) * 0.75
        }
        let [r, g, b] = s.cur[i]
        if (busyRef.current && Math.random() < 0.02) [r, g, b] = [255, 120, 60]
        const cx = (i % N) * cell + cell / 2
        const cy = Math.floor(i / N) * cell + cell / 2
        x.fillStyle = 'rgba(255,255,255,0.05)'
        x.beginPath()
        x.arc(cx, cy, cell * 0.42, 0, Math.PI * 2)
        x.fill()
        x.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`
        x.beginPath()
        x.arc(cx, cy, cell * 0.42 * scale, 0, Math.PI * 2)
        x.fill()
      }
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [size])

  return <canvas ref={ref} className="ledhead" style={{ width: size, height: size }} />
}
