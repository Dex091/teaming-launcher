import React from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/inter/200.css'
import '@fontsource/inter/300.css'
import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/inter/800.css'
import '@fontsource/inter/900.css'
import '@fontsource/inter/900-italic.css'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/500.css'
import '@fontsource/anton/400.css'
import '@fontsource/grenze-gotisch/700.css'
import '@fontsource/grenze-gotisch/800.css'
import '@fontsource/playfair-display/400-italic.css'
import '@fontsource/playfair-display/700.css'
import '@fontsource/space-grotesk/400.css'
import '@fontsource/space-grotesk/500.css'
import '@fontsource/space-grotesk/700.css'
import '@fontsource/space-mono/400.css'
import '@fontsource/space-mono/700.css'
import '@fontsource/doto/800.css'
import './styles.css'
import { getLang, t } from '../../shared/i18n/index.js'
import App from './App.jsx'
import { applyTheme, savedTheme } from './theme.js'

document.documentElement.lang = getLang()
applyTheme(savedTheme()) // до первого кадра — без вспышки другого оформления

/** Ошибка в одном месте интерфейса не должна оставлять пустое окно. */
class ErrorBoundary extends React.Component {
  state = { error: null }
  static getDerivedStateFromError(error) {
    return { error }
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="app-error">
        <h2>{t("Что-то сломалось в окне лаунчера")}</h2>
        <p className="mono">{String(this.state.error?.message || this.state.error)}</p>
        <div>
          <button className="btn install" onClick={() => location.reload()}>
            {t("Перезагрузить окно")}
          </button>{' '}
          <button className="btn" onClick={() => window.teaming.win.close()}>
            {t("Закрыть")}
          </button>
        </div>
      </div>
    )
  }
}

createRoot(document.getElementById('root')).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
)
