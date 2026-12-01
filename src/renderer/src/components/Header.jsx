import { useEffect, useState } from 'react'
import { Minus, Square, X, Folder } from '../icons.jsx'
import { UpdatePill } from './Update.jsx'
import { t } from '../../../shared/i18n/index.js'

const ITEMS = [
  ['home', t("Главная")],
  ['versions', t("Версии")],
  ['mods', t("Моды")],
  ['skin', t("Скин")],
  ['settings', t("Настройки")],
  ['console', t("Консоль")]
]

function useClock() {
  const fmt = () => new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
  const [t, setT] = useState(fmt)
  useEffect(() => {
    const i = setInterval(() => setT(fmt()), 10000)
    return () => clearInterval(i)
  }, [])
  return t
}

export default function Header({ page, setPage, running, busy }) {
  const clock = useClock()
  return (
    <header className="topbar">
      <div className="tb-logo">
        <span className="tb-mark" />
        teaming<span className="tb-slash">/launcher</span>
      </div>
      <nav className="tb-nav">
        {ITEMS.map(([id, label], i) => (
          <button key={id} title={label} className={`nav ${page === id ? 'active' : ''}`} onClick={() => setPage(id)}>
            <span className="idx">0{i + 1}</span>
            {label}
            {id === 'console' && running && <span className="nav-dot" />}
          </button>
        ))}
      </nav>
      <div className="tb-drag" onDoubleClick={() => window.teaming.win.max()} />
      <UpdatePill busy={busy} />
      <div className="tb-meta">{clock}</div>
      <div className="tb-controls">
        <button onClick={() => window.teaming.openFolder('')} title={t("Папка игры")}>
          <Folder size={15} />
        </button>
        <button onClick={() => window.teaming.win.min()} aria-label={t("Свернуть")}>
          <Minus size={15} />
        </button>
        <button onClick={() => window.teaming.win.max()} aria-label={t("Развернуть")}>
          <Square size={12} />
        </button>
        <button className="close" onClick={() => window.teaming.win.close()} aria-label={t("Закрыть")}>
          <X size={15} />
        </button>
      </div>
    </header>
  )
}
