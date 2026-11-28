import { useEffect, useState } from 'react'
import { FACES } from './TypeMark.jsx'
import { t } from '../../../shared/i18n/index.js'

// Anton и Grenze Gotisch без кириллицы — для русских слов их не берём
const CYRILLIC = FACES.map((_, n) => n).filter((n) => !/Anton|Grenze/.test(FACES[n].name))

/** «Вместе мы ___» — слово в конце меняется, каждый раз новым шрифтом. */
export default function Tagline({ value }) {
  if (!value) return null
  if (typeof value === 'string') return <p className="tagline">{value}</p>
  return <Rotating prefix={value.prefix} words={value.words || []} />
}

function Rotating({ prefix, words }) {
  const [i, setI] = useState(0)
  const [face, setFace] = useState(1)
  const [out, setOut] = useState(false)

  useEffect(() => {
    if (words.length < 2) return
    const id = setInterval(() => {
      setOut(true)
      setTimeout(() => {
        setI((n) => (n + 1) % words.length)
        setFace((f) => {
          const pool = CYRILLIC.filter((n) => n !== f)
          return pool[Math.floor(Math.random() * pool.length)]
        })
        setOut(false)
      }, 320)
    }, 2400)
    return () => clearInterval(id)
  }, [words.length])

  return (
    <p className="tagline rotating">
      <span className="tg-prefix">{t(prefix)}</span>{' '}
      <span className={`tg-word ${out ? 'out' : ''}`} style={FACES[face].style}>
        {t(words[i])}
      </span>
      <span className="tg-dot">.</span>
    </p>
  )
}
