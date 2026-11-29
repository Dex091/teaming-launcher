import { useEffect, useRef } from 'react'
import { frameGate } from './frameGate.js'

/*
 * Северное сияние в верхней части окна: несколько полупрозрачных «занавесей»,
 * которые медленно колышутся. Каждая занавесь — вертикальные лучи от светлой нижней кромки вверх,
 * яркость меняется вдоль кромки. Рисуется в половинном разрешении и размывается — мягко и дёшево.
 */
const RIBBONS = [
  // базовая высота (доля экрана), размах волны, длина волны, скорость, цвет кромки → цвет верха, яркость
  { y: 0.2, amp: 0.05, len: 0.9, speed: 0.07, bottom: [70, 255, 170], top: [40, 200, 210], glow: 0.55, height: 0.2 },
  { y: 0.28, amp: 0.04, len: 0.65, speed: -0.05, bottom: [80, 230, 255], top: [120, 110, 255], glow: 0.4, height: 0.17 },
  { y: 0.14, amp: 0.035, len: 1.3, speed: 0.04, bottom: [150, 255, 200], top: [190, 110, 255], glow: 0.3, height: 0.14 }
]

export default function Aurora() {
  const ref = useRef(null)
  useEffect(() => {
    const c = ref.current
    const x = c.getContext('2d')
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const K = 0.5 // половинное разрешение
    let w = 0
    let h = 0
    let raf = 0
    const t0 = performance.now()
    const resize = () => {
      w = Math.round(window.innerWidth * K)
      h = Math.round(window.innerHeight * K)
      c.width = w
      c.height = h
    }
    const gate = frameGate('сияние', 30) // медленное движение — 30 кадров/с хватает
    const frame = (now) => {
      raf = requestAnimationFrame(frame)
      if (gate(now)) gate.run(() => draw(now))
    }
    // для каждой занавеси — готовая вертикальная полоса-градиент (снизу яркая кромка, кверху тает);
    // в кадре её только растягиваем по нужной высоте — без сотен новых градиентов на кадр
    const strips = RIBBONS.map((r) => {
      const s = document.createElement('canvas')
      s.width = 1
      s.height = 128
      const g = s.getContext('2d')
      const gr = g.createLinearGradient(0, 128, 0, 0)
      gr.addColorStop(0, `rgba(${r.bottom.join(',')},0)`)
      gr.addColorStop(0.06, `rgba(${r.bottom.join(',')},1)`)
      gr.addColorStop(0.35, `rgba(${r.bottom.join(',')},0.55)`)
      gr.addColorStop(1, `rgba(${r.top.join(',')},0)`)
      g.fillStyle = gr
      g.fillRect(0, 0, 1, 128)
      return s
    })
    const draw = (now) => {
      const t = ((now - t0) / 1000) * (reduce ? 0.2 : 1)
      x.clearRect(0, 0, w, h)
      x.globalCompositeOperation = 'lighter'
      const step = 3
      RIBBONS.forEach((r, ri) => {
        for (let px = 0; px < w; px += step) {
          const u = px / w
          // кромка: две волны разной длины — занавесь изгибается
          const edge =
            h * (r.y + r.amp * Math.sin((u / r.len) * Math.PI * 2 + t * r.speed * 6) + r.amp * 0.5 * Math.sin((u / r.len) * Math.PI * 5.3 - t * r.speed * 9))
          // яркость вдоль кромки: складки и «бегущие» вспышки
          const fold = 0.5 + 0.5 * Math.sin(u * 23 + t * 0.9 + Math.sin(u * 7 - t * 0.4) * 2)
          const pulse = 0.6 + 0.4 * Math.sin(u * 4.5 - t * 0.35)
          const a = r.glow * fold * pulse
          if (a < 0.02) continue
          const top = edge - h * r.height * (0.7 + 0.5 * fold)
          x.globalAlpha = a
          x.drawImage(strips[ri], 0, 0, 1, 128, px, top, step, edge + h * 0.015 - top)
        }
      })
      x.globalAlpha = 1
      x.globalCompositeOperation = 'source-over'
    }
    resize()
    window.addEventListener('resize', resize)
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
    }
  }, [])
  return <canvas ref={ref} className="aurora" aria-hidden="true" />
}
