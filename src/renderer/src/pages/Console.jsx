import { useEffect, useRef, useState } from 'react'
import { Copy, X } from '../icons.jsx'
import { t } from '../../../shared/i18n/index.js'

const level = (l) =>
  /\bERROR\b|Exception|FATAL|Ошибка/.test(l) ? 'err' : /\bWARN\b/.test(l) ? 'warn' : l.startsWith('[TEAMING]') || l.startsWith('────') ? 'sys' : ''

export default function Console({ logs, clear, running }) {
  const ref = useRef(null)
  const [follow, setFollow] = useState(true)
  const [filter, setFilter] = useState('')

  useEffect(() => {
    if (follow && ref.current) ref.current.scrollTop = ref.current.scrollHeight
  }, [logs, follow])

  const shown = filter ? logs.filter((l) => l.toLowerCase().includes(filter.toLowerCase())) : logs

  return (
    <div className="console-page">
      <div className="page-head">
        <h1>
          <span className="idx">03</span>{t("Консоль")}{' '}{running && <span className="pill green">{t("игра работает")}</span>}
        </h1>
        <div className="console-actions">
          <input className="input sm" placeholder={t("Фильтр…")} value={filter} onChange={(e) => setFilter(e.target.value)} />
          <button className="btn" onClick={() => navigator.clipboard.writeText(logs.join('\n'))}>
            <Copy size={15} />{' '}{t("Копировать")}
          </button>
          <button className="btn" onClick={clear}>
            <X size={15} />{' '}{t("Очистить")}
          </button>
        </div>
      </div>
      <div
        className="console glass"
        ref={ref}
        onScroll={(e) => {
          const el = e.currentTarget
          setFollow(el.scrollHeight - el.scrollTop - el.clientHeight < 40)
        }}
      >
        {!shown.length && <div className="muted console-empty">{t("Здесь появятся логи игры после запуска.")}</div>}
        {shown.map((l, i) => (
          <div key={i} className={`log ${level(l)}`}>
            {l}
          </div>
        ))}
      </div>
    </div>
  )
}
