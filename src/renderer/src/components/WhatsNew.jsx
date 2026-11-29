import { useEffect } from 'react'
import { getLang } from '../../../shared/i18n/index.js'
import { itemText } from '../whatsnew.js'

// окно «Что нового» — только на русском и английском: на остальных языках интерфейса показываем английский
const TEXT = {
  ru: { title: 'Что нового', version: 'Версия {0}', minor: 'Исправили ошибки и улучшили работу', ok: 'Понятно', close: 'Закрыть', locale: 'ru' },
  en: { title: 'What’s new', version: 'Version {0}', minor: 'Bug fixes and improvements', ok: 'Got it', close: 'Close', locale: 'en' }
}
const L = () => (getLang() === 'ru' ? TEXT.ru : TEXT.en)

const fmtDate = (d) => {
  try {
    return new Date(d + 'T12:00:00').toLocaleDateString(L().locale, { day: 'numeric', month: 'long' })
  } catch {
    return d
  }
}

/** Окно «Что нового»: крупные версии — списком, мелкие — одной строкой. */
export default function WhatsNew({ entries, current, onClose }) {
  const tx = L()
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])

  const major = entries.filter((e) => !e.minor)
  const minor = entries.filter((e) => e.minor)

  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal wn" role="dialog" aria-label={tx.title}>
        <button className="modal-x" onClick={onClose} aria-label={tx.close}>
          ×
        </button>
        <div className="wn-head">
          <span className="wn-badge">v{current}</span>
          <h2>{tx.title}</h2>
        </div>
        <div className="wn-list">
          {major.map((e) => (
            <section key={e.v} className="wn-ver">
              <div className="wn-ver-head">
                <b>{tx.version.replace('{0}', e.v)}</b>
                <span>{fmtDate(e.date)}</span>
              </div>
              <ul>
                {e.items.map((it, i) => (
                  <li key={i}>
                    <span className="wn-ico">{it.icon}</span>
                    <span>{itemText(it)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {minor.length > 0 && (
            <section className="wn-ver wn-minor">
              <div className="wn-ver-head">
                <b>{minor.map((e) => e.v).join(', ')}</b>
              </div>
              <ul>
                <li>
                  <span className="wn-ico">🛠️</span>
                  <span>{tx.minor}</span>
                </li>
              </ul>
            </section>
          )}
        </div>
        <button className="play wn-ok" onClick={onClose}>
          {tx.ok}
        </button>
      </div>
    </div>
  )
}
