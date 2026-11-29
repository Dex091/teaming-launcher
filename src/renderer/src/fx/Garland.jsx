import { useEffect, useState } from 'react'

const COLORS = ['#ff3b4f', '#ffcf5a', '#3ee08f', '#4cc3ff', '#ff7ad9']

/*
 * Гирлянда под верхним меню: провод провисает дугами между точками крепления,
 * лампочки мерцают по очереди. Только украшение — мышь проходит сквозь.
 */
export default function Garland() {
  const [w, setW] = useState(window.innerWidth)
  useEffect(() => {
    const r = () => setW(window.innerWidth)
    window.addEventListener('resize', r)
    return () => window.removeEventListener('resize', r)
  }, [])

  const span = 230 // расстояние между креплениями
  const sag = 16
  const n = Math.max(2, Math.round(w / span))
  const seg = w / n
  const top = 4
  let d = `M 0 ${top}`
  const bulbs = []
  for (let i = 0; i < n; i++) {
    const x0 = i * seg
    d += ` Q ${x0 + seg / 2} ${top + sag * 2} ${x0 + seg} ${top}`
    // лампочки на дуге: точки квадратичной кривой
    const k = 6
    for (let j = 1; j < k; j++) {
      const tt = j / k
      const bx = x0 + seg * tt
      const by = top + 2 * (1 - tt) * tt * sag * 2
      bulbs.push({ x: bx, y: by, c: COLORS[(i * k + j) % COLORS.length], delay: ((i * k + j) * 0.37) % 2.6 })
    }
  }
  return (
    <svg className="garland" width={w} height={top + sag + 22} viewBox={`0 0 ${w} ${top + sag + 22}`} aria-hidden="true">
      <defs>
        {COLORS.map((c, i) => (
          <radialGradient key={c} id={`glow${i}`}>
            <stop offset="0" stopColor={c} stopOpacity="0.85" />
            <stop offset="1" stopColor={c} stopOpacity="0" />
          </radialGradient>
        ))}
      </defs>
      <path d={d} fill="none" stroke="rgba(20,40,30,0.9)" strokeWidth="1.6" />
      {bulbs.map((b, i) => (
        <g key={i} transform={`translate(${b.x.toFixed(1)} ${b.y.toFixed(1)})`}>
          <rect x="-1.6" y="0" width="3.2" height="3" rx="0.6" fill="#2b3a33" />
          {/* свечение — круг с градиентом, мерцает только прозрачностью (без фильтров — дёшево) */}
          <g className="bulb" style={{ animationDelay: `${b.delay}s` }}>
            <circle cx="0" cy="7" r="11" fill={`url(#glow${COLORS.indexOf(b.c)})`} />
            <ellipse cx="0" cy="7" rx="3.2" ry="4.6" fill={b.c} />
          </g>
        </g>
      ))}
    </svg>
  )
}
