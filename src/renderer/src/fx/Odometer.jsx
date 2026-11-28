import { useEffect, useState } from 'react'

const DIGITS = '0123456789'.split('')

function Digit({ value, delay }) {
  const [shown, setShown] = useState(0)
  useEffect(() => {
    const r = requestAnimationFrame(() => setShown(value))
    return () => cancelAnimationFrame(r)
  }, [value])
  return (
    <span className="odo-d">
      <span className="odo-strip" style={{ transform: `translateY(${-shown * 10}%)`, transitionDelay: `${delay}ms` }}>
        {DIGITS.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </span>
    </span>
  )
}

/** Счётчик, у которого цифры прокручиваются как барабаны. */
export default function Odometer({ value, className = '' }) {
  if (value == null) return <span className={`odo ${className}`}>—</span>
  const str = value.toLocaleString('ru-RU')
  const n = str.length
  return (
    <span className={`odo ${className}`} aria-label={str}>
      {[...str].map((ch, i) =>
        /\d/.test(ch) ? (
          <Digit key={n - i} value={+ch} delay={i * 70} />
        ) : (
          <span key={'s' + (n - i)} className="odo-sep">
            {ch}
          </span>
        )
      )}
    </span>
  )
}
