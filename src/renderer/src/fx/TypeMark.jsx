import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { t as tr } from '../../../shared/i18n/index.js'

// Гибрид «Микс + Анатомия»: каждая буква своим шрифтом,
// при наведении/загрузке появляется типографская разметка и подписи шрифтов.
export const FACES = [
  { name: 'Inter Black Italic', canvas: 'italic 900 100px Inter', style: { fontFamily: 'Inter', fontWeight: 900, fontStyle: 'italic' } },
  { name: 'Playfair Bold', canvas: '700 100px "Playfair Display"', style: { fontFamily: 'Playfair Display', fontWeight: 700 } },
  { name: 'JetBrains Mono', canvas: '500 100px "JetBrains Mono"', style: { fontFamily: 'JetBrains Mono', fontWeight: 500 } },
  { name: 'Anton', canvas: '400 100px Anton', style: { fontFamily: 'Anton', fontWeight: 400 } },
  { name: 'Grenze Gotisch', canvas: '700 100px "Grenze Gotisch"', style: { fontFamily: 'Grenze Gotisch', fontWeight: 700 } },
  { name: 'Inter Outline', canvas: '800 100px Inter', style: { fontFamily: 'Inter', fontWeight: 800, color: 'transparent', WebkitTextStroke: '2px #ecebf4' } },
  { name: 'Inter Thin', canvas: '200 100px Inter', style: { fontFamily: 'Inter', fontWeight: 200 } },
  { name: 'Playfair Italic', canvas: 'italic 400 100px "Playfair Display"', style: { fontFamily: 'Playfair Display', fontWeight: 400, fontStyle: 'italic' } }
]
const X_HEIGHT = 0.54

export default function TypeMark({ text, active, words = [] }) {
  const t = text[0].toUpperCase() + text.slice(1)
  const wrap = useRef(null)
  const marker = useRef(null)
  const letters = useRef([])
  const ctx = useRef(null)
  const [scales, setScales] = useState(null)
  const [faces, setFaces] = useState(() => [...t].map((_, i) => (i * 3) % FACES.length))
  const [swapping, setSwapping] = useState(-1)
  const [hover, setHover] = useState(false)
  const [forced, setForced] = useState(false)
  const [geo, setGeo] = useState(null)
  const open = hover || active || forced

  // Масштаб каждого шрифта, чтобы высота строчных у всех букв совпадала
  useEffect(() => {
    let off = false
    Promise.all(FACES.map((f) => document.fonts.load(f.canvas))).then(() => {
      if (off) return
      const c = document.createElement('canvas').getContext('2d')
      ctx.current = c
      setScales(
        FACES.map((f) => {
          c.font = f.canvas
          return (X_HEIGHT * 100) / c.measureText('x').actualBoundingBoxAscent
        })
      )
    })
    window.__debug = { ...(window.__debug || {}), typeOpen: setForced }
    return () => (off = true)
  }, [])

  // Смена шрифтов у букв
  useEffect(() => {
    const id = setInterval(
      () => {
        const i = Math.floor(Math.random() * t.length)
        setSwapping(i)
        setTimeout(() => {
          setFaces((f) => {
            // новый шрифт — только из тех, что сейчас не заняты другими буквами
            const free = FACES.map((_, n) => n).filter((n) => !f.includes(n))
            const next = free[Math.floor(Math.random() * free.length)] ?? f[i]
            return f.map((v, k) => (k === i ? next : v))
          })
          setSwapping(-1)
        }, 200)
      },
      open ? 1500 : 1000
    )
    return () => clearInterval(id)
  }, [t, open])

  // Геометрия: базовая линия, верх/низ каждой буквы
  const measure = () => {
    const w = wrap.current
    if (!w || !scales || !marker.current) return
    const base = parseFloat(getComputedStyle(w).fontSize)
    const wr = w.getBoundingClientRect()
    const baseline = marker.current.getBoundingClientRect().top - wr.top
    const c = ctx.current
    const ls = letters.current.slice(0, t.length).map((el, i) => {
      const r = el.getBoundingClientRect()
      const f = FACES[faces[i]]
      c.font = f.canvas
      const m = c.measureText(t[i])
      const k = (scales[faces[i]] * base) / 100
      return {
        x: r.left - wr.left + r.width / 2,
        top: baseline - m.actualBoundingBoxAscent * k,
        bottom: baseline + m.actualBoundingBoxDescent * k
      }
    })
    setGeo({ base, baseline, h: wr.height, ls })
  }
  useLayoutEffect(measure, [scales, faces, t])
  useEffect(() => {
    const ro = new ResizeObserver(measure)
    ro.observe(wrap.current)
    return () => ro.disconnect()
  })

  const guides = geo && [
    [tr("Высота прописных"), geo.baseline - 0.72 * geo.base, false, false],
    [tr("Высота строчных"), geo.baseline - X_HEIGHT * geo.base, true, true],
    [tr("Базовая линия"), geo.baseline, false, true],
    [tr("Нижние выносные"), geo.baseline + 0.24 * geo.base, true, false]
  ]

  return (
    <div
      ref={wrap}
      className={`wordmark typemark ${open ? 'open' : ''}`}
      aria-label={t}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <span ref={marker} className="tm-marker" />
      {[...t].map((ch, i) => (
        <span
          key={i}
          ref={(el) => (letters.current[i] = el)}
          className={`mx ${swapping === i ? 'out' : ''}`}
          style={{ ...FACES[faces[i]].style, fontSize: scales ? `${scales[faces[i]]}em` : undefined }}
        >
          {ch}
        </span>
      ))}

      {geo && (
        <div className="tm-guides">
          {guides.map(([label, y, dashed, core], i) => (
            <div
              key={label}
              className={`tm-line ${dashed ? 'dashed' : ''} ${core ? 'core' : ''}`}
              style={{ top: y, transitionDelay: `${i * 70}ms` }}
            />
          ))}
          {geo.ls.map((L, i) => {
            const up = i % 2 === 0
            const y1 = up ? 26 : Math.max(L.bottom, geo.baseline) + 8
            const y2 = up ? L.top - 8 : geo.h - 26
            return (
              <div
                key={i}
                className={`tm-ann ${up ? 'up' : 'down'}`}
                style={{ left: L.x, top: y1, height: Math.max(6, y2 - y1), transitionDelay: `${180 + i * 55}ms` }}
              >
                {words[i] && (
                  <span className="tm-label">
                    <b>{words[i][0]}</b>
                    {words[i].slice(1)}
                  </span>
                )}
                <i className="tm-dot" />
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
