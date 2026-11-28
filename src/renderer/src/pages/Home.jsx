import TypeMark from '../fx/TypeMark.jsx'
import ServerPanel from '../components/ServerPanel.jsx'
import Tagline from '../fx/Tagline.jsx'
import { t } from '../../../shared/i18n/index.js'

export default function Home({ brand, busy, selected, onPlayServer }) {
  return (
    <div className="home">
      <section className="home-main">
        <div className="label meta-line">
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
