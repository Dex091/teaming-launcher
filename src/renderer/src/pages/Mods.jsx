import { useEffect, useRef, useState } from 'react'
import { Search, Folder, X, Check, Refresh } from '../icons.jsx'
import { LOADER_LABEL } from '../components/PlayBar.jsx'
import { t } from '../../../shared/i18n/index.js'

const api = window.teaming
const fmtNum = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + t(" млн") : n >= 1e3 ? Math.round(n / 1e3) + t(" тыс") : String(n || 0))

function PackCard({ pack, busy, onPlay, toast }) {
  const [st, setSt] = useState(null)
  const [prog, setProg] = useState(null)
  const [working, setWorking] = useState(false)

  const refresh = () => api.pack.status().then(setSt)
  useEffect(() => {
    refresh()
    return api.pack.onProgress(setProg)
  }, [])

  const install = async () => {
    setWorking(true)
    const r = await api.pack.install()
    setWorking(false)
    refresh()
    if (!r.ok) toast('error', r.error)
    else if (r.failed?.length) toast('error', t("Не скачались: {0}", [r.failed.map((f) => f.entry).join(', ')]))
  }

  const pct = prog?.total ? prog.done / prog.total : null
  const state = !st ? '' : !st.installed ? t("Не установлен") : st.upToDate ? t("Установлен") : t("Есть обновление")

  return (
    <section className="pack">
      <div className="pack-glow" />
      <div className="pack-main">
        <span className="label">{t("Наш модпак")}</span>
        <h2>{pack.name}</h2>
        <p>{t(pack.description)}</p>
        <div className="pack-chips">
          <span>Minecraft {pack.minecraft}</span>
          <span>{LOADER_LABEL[pack.loader]}</span>
          <span>{pack.mods.length}{' '}{t("модов")}</span>
          {pack.source === 'github' && <span>{pack.version ? `GitHub · v${pack.version}` : 'GitHub'}</span>}
          {st?.offline && <span className="st warn">{t("Нет связи с GitHub — последняя сохранённая версия")}</span>}
          {state && <span className={`st ${st?.upToDate ? 'ok' : 'warn'}`}>{state}</span>}
        </div>
        {st?.failed?.length > 0 && (
          <div className="pack-failed">
            {st.failed.map((f) => (
              <div key={f.entry}>
                <b>{f.entry}</b> — {f.reason}
                {f.url && (
                  <button className="link-btn" onClick={() => api.openLink(f.url)}>
                    {' '}
                    {t("открыть →")}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="pack-actions">
        {working ? (
          <div className="pack-progress">
            <div className="pb-status-text">{prog?.text || t("Готовлю…")}</div>
            <div className="pb-line">
              <div style={{ width: `${(pct ?? 0.05) * 100}%` }} />
            </div>
          </div>
        ) : (
          <>
            <button className="play pack-play" onClick={onPlay} disabled={busy}>
              <span className="play-label">{t("Играть")}</span>
              <span className="play-arrow">→</span>
            </button>
            <div className="pack-row">
              <button className="btn" onClick={install} disabled={busy}>
                <Refresh size={14} /> {st?.installed ? (st.upToDate ? t("Переустановить") : t("Обновить")) : t("Скачать")}
              </button>
              <button className="btn" onClick={() => api.openInstance({ pack: true }, 'mods')}>
                <Folder size={14} />{' '}{t("Папка")}
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  )
}

function ModIcon({ src, title }) {
  const [bad, setBad] = useState(false)
  if (!src || bad) return <div className="mod-icon empty">{(title || '?')[0]}</div>
  return <img className="mod-icon" src={src} alt="" onError={() => setBad(true)} />
}

function Installed({ profile, mods, reload, toast }) {
  if (!mods) return <div className="spinner" />
  if (!mods.length) return <div className="mods-empty">{t("Модов пока нет — найди их на вкладках Modrinth или CurseForge.")}</div>
  return (
    <div className="mod-list">
      {mods.map((m) => (
        <div key={m.file} className={`mod-row ${m.enabled ? '' : 'off'}`}>
          <ModIcon src={m.icon} title={m.title} />
          <div className="mod-body">
            <div className="mod-title">
              {m.title}
              {m.managed === 'pack' && <span className="tag pack">{t("из пака")}</span>}
              {m.dependency && <span className="tag">{t("зависимость")}</span>}
            </div>
            <div className="mod-sub">
              {m.version || m.file} · {m.source === 'local' ? t("добавлен вручную") : m.source === 'curseforge' ? 'CurseForge' : 'Modrinth'}
            </div>
          </div>
          <button
            className={`toggle ${m.enabled ? 'on' : ''}`}
            title={m.enabled ? t("Выключить") : t("Включить")}
            onClick={async () => {
              await api.mods.toggle({ profile, file: m.file, enabled: !m.enabled })
              reload()
            }}
          >
            <span />
          </button>
          <button
            className="icon-btn"
            title={t("Удалить")}
            onClick={async () => {
              const r = await api.mods.remove({ profile, file: m.file })
              if (!r.ok) toast('error', r.error)
              reload()
            }}
          >
            <X size={15} />
          </button>
        </div>
      ))}
    </div>
  )
}

function Browse({ source, profile, installedKeys, onInstalled, toast, curseforge }) {
  const [query, setQuery] = useState('')
  const [res, setRes] = useState(null)
  const [err, setErr] = useState(null)
  const [state, setState] = useState({}) // id -> 'busy' | 'done' | {manual}
  const timer = useRef(null)

  const load = async (offset = 0) => {
    const r = await api.mods.search({ source, query, profile, offset })
    if (!r.ok) return setErr(r)
    setErr(null)
    setRes((prev) => (offset && prev ? { ...r, hits: [...prev.hits, ...r.hits] } : r))
  }
  useEffect(() => {
    if (source === 'curseforge' && !curseforge) return
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      setRes(null)
      load(0)
    }, query ? 380 : 0)
    return () => clearTimeout(timer.current)
  }, [query, source, JSON.stringify(profile)])

  if (source === 'curseforge' && !curseforge)
    return (
      <div className="mods-empty">
        <b>{t("CurseForge подключается по API-ключу.")}</b>{' '}{t("Получи бесплатный ключ на console.curseforge.com и впиши его в")}{' '}
        <code>curseforgeApiKey</code>{' '}{t("в brand.config.json — после пересборки вкладка заработает.")}
        <button className="link-btn" onClick={() => api.openLink('https://console.curseforge.com/')}>
          {' '}
          {t("Открыть консоль CurseForge →")}
        </button>
      </div>
    )

  const install = async (h) => {
    setState((s) => ({ ...s, [h.id]: 'busy' }))
    const r = await api.mods.install({ source, id: h.id, profile })
    if (r.ok) {
      setState((s) => ({ ...s, [h.id]: 'done' }))
      onInstalled()
      if (r.installed?.length > 1) toast('ok', t("Поставлено: {0}", [r.installed.join(', ')]))
    } else if (r.code === 'MANUAL') setState((s) => ({ ...s, [h.id]: { manual: r.url || h.url } }))
    else {
      setState((s) => ({ ...s, [h.id]: undefined }))
      toast('error', r.error)
    }
  }

  return (
    <>
      <div className="mods-search">
        <Search size={16} />
        <input placeholder={t("Поиск на {0}", [source === 'curseforge' ? 'CurseForge' : 'Modrinth'])} value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {err && <div className="mods-empty">{err.error}</div>}
      {!res && !err && <div className="spinner" />}
      {res && (
        <div className="mod-list">
          {res.hits.map((h) => {
            const s = state[h.id]
            const has = installedKeys.has(`${source}:${h.id}`) || s === 'done'
            return (
              <div key={h.id} className="mod-row">
                <ModIcon src={h.icon} title={h.title} />
                <div className="mod-body">
                  <div className="mod-title">
                    {h.title} <span className="mod-author">{h.author}</span>
                  </div>
                  <div className="mod-sub clamp">{h.description}</div>
                </div>
                <div className="mod-dl">{fmtNum(h.downloads)}</div>
                {s?.manual ? (
                  <button className="btn" onClick={() => api.openLink(s.manual)}>
                    {t("Только с сайта →")}
                  </button>
                ) : (
                  <button className={`btn install ${has ? 'done' : ''}`} disabled={has || s === 'busy'} onClick={() => install(h)}>
                    {s === 'busy' ? <span className="spinner sm" /> : has ? <Check size={14} /> : null}
                    {s === 'busy' ? t("Ставлю") : has ? t("Установлен") : t("Установить")}
                  </button>
                )}
              </div>
            )
          })}
          {!res.hits.length && <div className="mods-empty">{t("Ничего не нашлось для этой версии и загрузчика.")}</div>}
          {res.hits.length < res.total && (
            <button className="btn more" onClick={() => load(res.hits.length)}>
              {t("Показать ещё")}
            </button>
          )}
        </div>
      )}
    </>
  )
}

export default function Mods({ brand, profile, profileLabel, busy, onPlayPack, onSwitchLoader, toast }) {
  const [tab, setTab] = useState('installed')
  const [mods, setMods] = useState(null)
  const vanilla = !profile.pack && profile.loader === 'vanilla'

  const reload = () => {
    if (vanilla) return setMods([])
    api.mods.list({ profile }).then((r) => setMods(r.ok ? r.mods : []))
  }
  useEffect(() => {
    setMods(null)
    reload()
  }, [JSON.stringify(profile)])

  const installedKeys = new Set((mods || []).map((m) => m.key).filter(Boolean))

  return (
    <div className="mods-page">
      <div className="page-head">
        <h1>
          <span className="idx">02</span>{t("Моды")}
        </h1>
      </div>

      {brand.modpack && <PackCard pack={brand.modpack} busy={busy} onPlay={onPlayPack} toast={toast} />}

      <section className="mods-panel">
        <div className="mods-head">
          <div>
            <span className="label">{t("Сборка")}</span>
            <div className="mods-profile">{profileLabel}</div>
          </div>
          <div className="tabs">
            {[
              ['installed', t("Установленные{0}", [mods?.length ? ` · ${mods.length}` : ''])],
              ['modrinth', 'Modrinth'],
              ['curseforge', 'CurseForge']
            ].map(([id, l]) => (
              <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
                {l}
              </button>
            ))}
          </div>
          {!vanilla && (
            <button className="btn" onClick={() => api.openInstance(profile, 'mods')}>
              <Folder size={14} />{' '}{t("Папка модов")}
            </button>
          )}
        </div>

        {vanilla ? (
          <div className="mods-empty">
            {t("Сейчас выбрана ванильная версия — моды работают только с загрузчиком.")}
            <div className="pack-row">
              <button className="btn" onClick={() => onSwitchLoader('fabric')}>
                {t("Переключиться на Fabric")}
              </button>
              <button className="btn" onClick={() => onSwitchLoader('forge')}>
                {t("Переключиться на Forge")}
              </button>
            </div>
          </div>
        ) : tab === 'installed' ? (
          <Installed profile={profile} mods={mods} reload={reload} toast={toast} />
        ) : (
          <Browse
            key={tab}
            source={tab}
            profile={profile}
            installedKeys={installedKeys}
            onInstalled={reload}
            toast={toast}
            curseforge={brand.curseforge}
          />
        )}
      </section>
    </div>
  )
}
