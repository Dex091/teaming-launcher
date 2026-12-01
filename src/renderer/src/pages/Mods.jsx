import { useEffect, useState } from 'react'
import { Folder, Refresh } from '../icons.jsx'
import { LOADER_LABEL } from '../components/PlayBar.jsx'
import Catalog from '../components/Catalog.jsx'
import Installed from '../components/Installed.jsx'
import { t } from '../../../shared/i18n/index.js'

const api = window.teaming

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

export default function Mods({ brand, profile, profileLabel, ctx, busy, onPlayPack, toast, releases, preset, onModpack, insts, selectedKey }) {
  const [tab, setTab] = useState('catalog')

  return (
    <div className="mods-page">
      <div className="page-head">
        <h1>
          <span className="idx">03</span>{t("Моды")}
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
              ['catalog', t("Каталог")],
              ['installed', t("Установленное")]
            ].map(([id, l]) => (
              <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
                {l}
              </button>
            ))}
          </div>
        </div>

        {tab === 'catalog' ? (
          <Catalog
            profile={profile}
            profileLabel={profileLabel}
            ctx={ctx}
            releases={releases}
            curseforge={brand.curseforge}
            toast={toast}
            preset={preset}
            insts={insts}
            selectedKey={selectedKey}
            onModpack={onModpack}
          />
        ) : (
          <Installed profile={profile} ctx={ctx} toast={toast} />
        )}
      </section>
    </div>
  )
}
