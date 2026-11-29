import { useEffect } from 'react'
import { t, getLang } from '../../../shared/i18n/index.js'
import { itemText } from '../whatsnew.js'

const fmtDate = (d) => {
  try {
    return new Date(d + 'T12:00:00').toLocaleDateString(getLang(), { day: 'numeric', month: 'long' })
  } catch {
    return d
  }
}

/** Окно «Что нового»: крупные версии — списком, мелкие — одной строкой. */
export default function WhatsNew({ entries, current, onClose }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])

  const major = entries.filter((e) => !e.minor)
  const minor = entries.filter((e) => e.minor)

  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal wn" role="dialog" aria-label={t('Что нового')}>
        <button className="modal-x" onClick={onClose} aria-label={t('Закрыть')}>
          ×
        </button>
        <div className="wn-head">
          <span className="wn-badge">v{current}</span>
          <h2>{t('Что нового')}</h2>
        </div>
        <div className="wn-list">
          {major.map((e) => (
            <section key={e.v} className="wn-ver">
              <div className="wn-ver-head">
                <b>{t('Версия {0}', [e.v])}</b>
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
                  <span>{t('Исправили ошибки и улучшили работу')}</span>
                </li>
              </ul>
            </section>
          )}
        </div>
        <button className="play wn-ok" onClick={onClose}>
          {t('Понятно')}
        </button>
      </div>
    </div>
  )
}
