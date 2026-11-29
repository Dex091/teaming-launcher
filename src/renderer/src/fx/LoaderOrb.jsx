import { useEffect, useRef } from 'react'
import { frameGate } from './frameGate.js'

// Концентрические кольца-портал как прогресс + маленький геометрический глиф этапа в центре.
const GLYPHS = {
  meta(x, r, t) {
    // лучи из точек
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + t * 0.6
      const len = r * (0.55 + 0.45 * Math.abs(Math.sin(t * 2 + i)))
      x.strokeStyle = 'rgba(255,255,255,0.5)'
      x.lineWidth = 1
      x.beginPath()
      x.moveTo(0, 0)
      x.lineTo(Math.cos(a) * len, Math.sin(a) * len)
      x.stroke()
      x.fillStyle = '#fff'
      x.beginPath()
      x.arc(Math.cos(a) * len, Math.sin(a) * len, 1.6, 0, 7)
      x.fill()
    }
  },
  java(x, r, t) {
    // часы
    x.strokeStyle = '#fff'
    x.lineWidth = 1.5
    x.beginPath()
    x.moveTo(0, 0)
    x.lineTo(Math.cos(t * 3) * r * 0.9, Math.sin(t * 3) * r * 0.9)
    x.moveTo(0, 0)
    x.lineTo(Math.cos(t * 0.5) * r * 0.55, Math.sin(t * 0.5) * r * 0.55)
    x.stroke()
    x.fillStyle = '#ff4d12'
    x.beginPath()
    x.arc(0, 0, 2.2, 0, 7)
    x.fill()
  },
  files(x, r, t) {
    // кольцо стрелок
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 - t
      x.save()
      x.rotate(a)
      x.translate(r * 0.8, 0)
      x.fillStyle = `rgba(255,255,255,${0.35 + 0.65 * ((i / 16 + t * 0.3) % 1)})`
      x.beginPath()
      x.moveTo(3, 0)
      x.lineTo(-2, -2)
      x.lineTo(-2, 2)
      x.fill()
      x.restore()
    }
  },
  dots(x, r, t) {
    // лента из точек
    const cols = ['#6b4dff', '#ff5ac8', '#a9d2f2', '#ff4d12']
    for (let i = 0; i < 14; i++) {
      const p = i / 13
      const px = (p - 0.5) * r * 1.8
      const py = Math.sin(p * Math.PI * 2 + t * 4) * r * 0.45
      x.fillStyle = cols[i % 4]
      x.beginPath()
      x.arc(px, py, 1.8, 0, 7)
      x.fill()
    }
  }
}
const STAGE = { meta: 'meta', java: 'java', files: 'files', natives: 'dots', assets: 'dots', launch: 'dots' }

export default function LoaderOrb({ pct, stage, size = 56 }) {
  const ref = useRef(null)
  const live = useRef({ pct, stage })
  live.current = { pct, stage }

  useEffect(() => {
    const c = ref.current
    const dpr = window.devicePixelRatio || 1
    c.width = c.height = size * dpr
    const x = c.getContext('2d')
    let raf = 0
    let shown = 0
    const t0 = performance.now()
    const gate = frameGate('загрузка')
    const frame = (now) => {
      raf = requestAnimationFrame(frame)
      if (gate(now)) gate.run(() => draw(now))
    }
    const draw = (now) => {
      const t = (now - t0) / 1000
      const { pct, stage } = live.current
      shown += ((pct ?? 0) - shown) * 0.12
      x.setTransform(dpr, 0, 0, dpr, size / 2 * dpr, size / 2 * dpr)
      x.clearRect(-size, -size, size * 2, size * 2)
      const rings = [
        [size * 0.46, shown, '#6b4dff'],
        [size * 0.38, pct == null ? 0.25 : Math.min(1, shown * 1.15), '#2f6bff'],
        [size * 0.3, 0.3, '#ff5ac8']
      ]
      rings.forEach(([r, p, col], i) => {
        x.strokeStyle = 'rgba(255,255,255,0.07)'
        x.lineWidth = 2
        x.beginPath()
        x.arc(0, 0, r, 0, Math.PI * 2)
        x.stroke()
        const start = i === 2 || pct == null ? t * (2 + i) : -Math.PI / 2
        x.strokeStyle = col
        x.shadowColor = col
        x.shadowBlur = 8
        x.lineWidth = 2.5
        x.lineCap = 'round'
        x.beginPath()
        x.arc(0, 0, r, start, start + Math.max(0.02, p) * Math.PI * 2)
        x.stroke()
        x.shadowBlur = 0
      })
      ;(GLYPHS[STAGE[stage]] || GLYPHS.meta)(x, size * 0.2, t)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [size])

  return <canvas ref={ref} className="orb" style={{ width: size, height: size }} />
}
