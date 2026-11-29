import { useEffect, useState } from 'react'
import Odometer from '../fx/Odometer.jsx'
import { Motd } from '../motd.jsx'
import { Chevron, Refresh } from '../icons.jsx'
import fallbackIcon from '../assets/server-icon.png'
import { t } from '../../../shared/i18n/index.js'

// текст MOTD без цветовых кодов — чтобы узнать стандартное «A Minecraft Server»
const plain = (d) => {
  if (d == null) return ''
  if (typeof d === 'string') return d.replace(/§./g, '').trim()
  return [d.text || '', ...(d.extra || []).map(plain)].join('').replace(/§./g, '').trim()
}

function PingBars({ ms }) {
  const lvl = ms == null ? 0 : ms < 60 ? 4 : ms < 120 ? 3 : ms < 220 ? 2 : 1
  return (
    <span className={`bars l${lvl}`}>
      {[1, 2, 3, 4].map((i) => (
        <i key={i} className={i <= lvl ? 'on' : ''} style={{ height: 3 + i * 3 }} />
      ))}
    </span>
  )
}

export default function ServerPanel({ server, busy, onPlay }) {
  const [st, setSt] = useState(null)
  const [loading, setLoading] = useState(true)

  const refresh = async () => {
    setLoading(true)
    setSt(await window.teaming.ping(server.address, server.port))
    setLoading(false)
  }
  useEffect(() => {
    refresh()
    const t = setInterval(refresh, 30000)
    return () => clearInterval(t)
  }, [server.address, server.port])

  const [showList, setShowList] = useState(false)

  const online = st?.ok
  // сервер отдаёт до 12 случайных игроков; ники с § — это не игроки, а текст
  const sample = (st?.players?.sample || []).filter((p) => p.name && !p.name.includes('§'))
  const fill = online && st.players.max ? Math.min(1, st.players.online / st.players.max) : 0
  const list = showList && online

  return (
    <aside className={`server ${online ? 'on' : st ? 'off' : ''}`}>
      <div className="label row-between">
        {list ? (
          <button className="srv-back" onClick={() => setShowList(false)}>
            <Chevron size={14} style={{ transform: 'rotate(-90deg)' }} /> {t("Назад")}
          </button>
        ) : (
          <span>{t("Сервер")}</span>
        )}
        <button className="icon-btn" onClick={refresh} title={t("Обновить")}>
          <Refresh size={14} className={loading ? 'spin' : ''} />
        </button>
      </div>

      {/* список ложится поверх обычного вида, чтобы карточка не меняла размер */}
      <div className="srv-body">
      {list && (
        <div className="srv-players">
          <div className="srv-name">{t("Кто на сервере")} · {st.players.online}</div>
          {sample.map((p) => (
            <div key={p.id || p.name} className="srv-player">
              <img src={`https://mc-heads.net/avatar/${encodeURIComponent(p.name)}/24`} alt="" />
              {p.name}
            </div>
          ))}
          {!st.players.online && <div className="muted">{t("Сейчас никого нет")}</div>}
          {st.players.online > 0 && !sample.length && <div className="muted">{t("Сервер не показывает список")}</div>}
          {sample.length > 0 && st.players.online > sample.length && <div className="muted">{t("и ещё {0}", [st.players.online - sample.length])}</div>}
        </div>
      )}
      <div className="srv-main" style={list ? { visibility: 'hidden' } : undefined}>
      <div className="srv-head">
        {/* у сервера нет своей иконки — показываем логотип Teaming */}
        <img className="srv-icon" src={st?.favicon || fallbackIcon} alt="" />
        <div>
          <div className="srv-name">{server.name}</div>
          <div className="srv-addr">{server.address}</div>
        </div>
        <span className={`srv-led ${online ? 'on' : st ? 'off' : ''}`} />
      </div>

      <button className="srv-count" onClick={() => setShowList(true)} disabled={!online} title={t("Кто на сервере")}>
        <Odometer value={online ? st.players.online : null} />
      </button>
      <div className="srv-count-label">
        <span>{t("игроков онлайн")}</span>
        <span>{t("из")}{' '}{online ? st.players.max.toLocaleString('ru-RU') : '—'}</span>
      </div>
      <div className="srv-meter">
        <div style={{ width: `${fill * 100}%` }} />
      </div>

      <div className="srv-motd">
        {loading && !st ? <span className="muted">{t("Опрашиваю сервер…")}</span> : online ? <Motd value={server.motd && /^(A Minecraft Server)?$/i.test(plain(st.description)) ? server.motd : st.description} /> : <span className="muted">{st?.error || t("Сервер недоступен")}</span>}
      </div>

      <div className="srv-stats">
        <div>
          <span className="label">{t("Пинг")}</span>
          <span className="srv-stat">
            <PingBars ms={online ? st.latency : null} /> {online ? t("{0} мс", [st.latency]) : '—'}
          </span>
        </div>
        <div>
          <span className="label">{t("Версия")}</span>
          <span className="srv-stat">{online ? st.version?.name?.replace(/§./g, '').slice(0, 22) : '—'}</span>
        </div>
      </div>
      </div>
      </div>

      <button className="srv-join" onClick={onPlay} disabled={busy}>
        <span>{t("Подключиться")}</span>
        <span className="arrow">→</span>
      </button>
    </aside>
  )
}
