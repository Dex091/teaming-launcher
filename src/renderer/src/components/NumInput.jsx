import { useEffect, useState } from 'react'

/** Числовое поле: пока печатаешь — не вмешивается, при выходе из поля принимает число или возвращает прежнее. */
export default function NumInput({ value, min = 1, max = 16384, onChange, ...rest }) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  const commit = () => {
    const n = Math.round(+text)
    if (n >= min && n <= max) onChange(n)
    else setText(String(value))
  }
  return (
    <input
      {...rest}
      className="input sm"
      type="number"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  )
}
