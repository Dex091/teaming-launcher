import TypeMark from '../fx/TypeMark.jsx'
import ServerPanel from '../components/ServerPanel.jsx'
import Tagline from '../fx/Tagline.jsx'
import { t } from '../../../shared/i18n/index.js'

/** Сколько дней до Нового года (в первые две недели января — поздравление). */
function newYearChip() {
  const now = new Date()
  if (now.getMonth() === 0 && now.getDate() <= 14) return t("С Новым годом!")
  const ny = new Date(now.getFullYear() + 1, 0, 1)
  const days = Math.ceil((ny - now) / 86400000)
  return t("Новый год через {0} дн.", [days])
}

export default function Home({ brand, busy, selected, onPlayServer, theme }) {
  return (
    <div className="home">
      <section className="home-main">
        <div className="label meta-line">
          {theme === 'newyear' && <span className="ny-chip">❄ {newYearChip()}</span>}
          <span>{t("Лаунчер сообщества")}</span>
          <span>Java Edition</span>
          <span>{t("Офлайн-профиль")}</span>
          <span>{selected || '—'}</span>
        </div>
        <TypeMark
          text={brand.wordmark || brand.name.toLowerCase()}
          words={brand.letterWords}
          active={busy}
        />
        <Tagline value={brand.tagline} />
      </section>

      {brand.server && <ServerPanel server={brand.server} busy={busy} onPlay={onPlayServer} />}
    </div>
  )
}
