import { useEffect, useRef } from 'react'
import { frameGate } from './frameGate.js'

/*
 * Падающий снег поверх фона, под стеклянными панелями (сквозь них он виден размыто).
 * Снежинки разной величины: крупные ближе — падают быстрее и чуть светятся.
 * Мышь поднимает лёгкий ветер. В свёрнутом окне не рисует.
 */
/** Картинка снежинки: мягкое пятно с ореолом (крупные) или чёткая точка (мелкие). Рисуется один раз. */
function sprite(glow) {
  const c = document.createElement('canvas')
  c.width = c.height = 32
  const x = c.getContext('2d')
  const g = x.createRadialGradient(16, 16, 0, 16, 16, 16)
  if (glow) {
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.2, 'rgba(255,255,255,1)')
    g.addColorStop(0.45, 'rgba(225,240,255,0.55)')
    g.addColorStop(1, 'rgba(200,230,255,0)')
  } else {
    g.addColorStop(0, 'rgba(242,248,255,1)')
    g.addColorStop(0.8, 'rgba(242,248,255,1)')
    g.addColorStop(1, 'rgba(242,248,255,0)')
  }
  x.fillStyle = g
  x.fillRect(0, 0, 32, 32)
  return c
}
let GLOW, DOT

export default function Snow() {
  const ref = useRef(null)
  useEffect(() => {
    const c = ref.current
    const x = c.getContext('2d')
    GLOW ||= sprite(true)
    DOT ||= sprite(false)
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    let w = 0
    let h = 0
    let flakes = []
    let wind = 0
    let windTarget = 0
    let raf = 0
    let last = performance.now()
    let lastMouse = null

    const make = (top) => {
      const z = Math.random() // 0 — далеко, 1 — близко
      return {
        x: Math.random() * w,
        y: top ? -10 - Math.random() * h * 0.3 : Math.random() * h,
        r: 0.9 + z * z * 2.8,
        vy: 18 + z * 46,
        sway: 6 + Math.random() * 18,
        phase: Math.random() * Math.PI * 2,
        freq: 0.4 + Math.random() * 0.9,
        a: 0.45 + z * 0.5,
        z
      }
    }
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      w = window.innerWidth
      h = window.innerHeight
      c.width = Math.round(w * dpr)
      c.height = Math.round(h * dpr)
      x.setTransform(dpr, 0, 0, dpr, 0, 0)
      const want = Math.round(Math.min(260, (w * h) / (reduce ? 26000 : 5500)))
      while (flakes.length < want) flakes.push(make(false))
      flakes.length = want
    }
    const move = (e) => {
      if (lastMouse) windTarget = Math.max(-60, Math.min(60, windTarget + (e.clientX - lastMouse) * 0.4))
      lastMouse = e.clientX
    }
    const gate = frameGate('снег')
    const frame = (now) => {
      raf = requestAnimationFrame(frame)
      if (!gate(now)) {
        if (document.hidden) last = now
        return
      }
      gate.run(() => draw(now))
    }
    const draw = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      windTarget *= 0.96
      wind += (windTarget - wind) * 0.04
      x.clearRect(0, 0, w, h)
      for (const f of flakes) {
        f.phase += f.freq * dt
        f.y += f.vy * dt * (reduce ? 0.4 : 1)
        f.x += (Math.sin(f.phase) * f.sway * 0.6 + wind * (0.4 + f.z)) * dt
        if (f.y > h + 8) Object.assign(f, make(true), { y: -8 })
        if (f.x < -10) f.x += w + 20
        if (f.x > w + 10) f.x -= w + 20
        x.globalAlpha = f.a
        // готовые картинки снежинок вместо градиента на каждую в каждом кадре
        const sz = f.r > 2.2 ? f.r * 4.8 : f.r * 2
        x.drawImage(f.r > 2.2 ? GLOW : DOT, f.x - sz / 2, f.y - sz / 2, sz, sz)
      }
      x.globalAlpha = 1
    }
    resize()
    window.addEventListener('resize', resize)
    window.addEventListener('pointermove', move)
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointermove', move)
    }
  }, [])
  return <canvas ref={ref} className="snow" aria-hidden="true" />
}
