import { useEffect, useMemo, useRef, useState } from 'react'
import { Search, Check } from '../icons.jsx'
import LedHead from '../fx/LedHead.jsx'
import LoaderOrb from '../fx/LoaderOrb.jsx'
import { t } from '../../../shared/i18n/index.js'

const STAGE_LABEL = {
  meta: t("Подготовка"),
  files: t("Файлы игры"),
  java: 'Java',
  natives: t("Нативные библиотеки"),
  assets: t("Ресурсы"),
  launch: t("Запуск"),
  loader: t("Загрузчик модов"),
  mods: t("Моды")
}
const TYPE_LABEL = { release: t("релиз"), snapshot: t("снапшот"), old_beta: t("бета"), old_alpha: t("альфа") }
export const LOADER_LABEL = { vanilla: t("Ванилла"), fabric: 'Fabric', forge: 'Forge', neoforge: 'NeoForge', quilt: 'Quilt' }

const fmtMb = (n) => (n ? (n / 1024 ** 2).toFixed(n > 1024 ** 3 ? 0 : 1) : '0')

function VersionPicker({ versions, installed, latest, selected, loader, support, pack, inst, onPick, onLoader, onOptifine }) {
  const [open, setOpen] = useState(false)
  const tabOf = (l) => (l === 'inst' || (l === 'pack' && !pack) ? 'vanilla' : l)
  const [tab, setTab] = useState(tabOf(loader))
  const [q, setQ] = useState('')
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    setTab(tabOf(loader))
    const close = (e) => !ref.current?.contains(e.target) && setOpen(false)
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [open])

  const forTab = (t) => (t === 'vanilla' ? versions : versions.filter((v) => support?.[t]?.includes(v.id)))

  const list = useMemo(
    () => forTab(tab).filter((v) => v.id.toLowerCase().includes(q.toLowerCase())).slice(0, 300),
    [versions, q, tab, support]
  )
  const sel = versions.find((v) => v.id === selected)

  const pick = (id) => {
    onLoader(tab)
    onPick(id)
    setOpen(false)
  }

  const isPack = loader === 'pack'
  const isInst = loader === 'inst' && inst
  const tabs = [
    ['vanilla', t("Ванилла")],
    ['fabric', 'Fabric'],
    ['forge', 'Forge'],
    ['neoforge', 'NeoForge'],
    ['quilt', 'Quilt'],
    ['optifine', 'OptiFine'],
    ...(pack ? [['pack', t("★ Модпак")]] : [])
  ]

  return (
    <div className="vpick" ref={ref}>
      <button className={`vpick-btn ${open ? 'open' : ''}`} onClick={() => setOpen((o) => !o)}>
        <span className="label">{isPack || isInst ? t("Сборка") : t("Версия")}</span>
        <span className="vpick-value">
          {isPack ? pack?.name || t("Модпак") : isInst ? inst.name : selected || '—'}
          <span className="vpick-tag">
            {isPack
              ? pack && `${pack.minecraft} · ${LOADER_LABEL[pack.loader]}`
              : isInst
                ? `${inst.mc} · ${LOADER_LABEL[inst.loader]}`
              : loader !== 'vanilla'
                ? LOADER_LABEL[loader]
                : selected === latest?.release
                  ? t("новая")
                  : sel?.type
                    ? TYPE_LABEL[sel.type]
                    : ''}
          </span>
        </span>
      </button>
      {open && (
        <div className="vpick-pop wide">
          <div className="vpick-tabs">
            {tabs.map(([id, label]) => (
              <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
                {label}
              </button>
            ))}
          </div>

          {tab === 'pack' && pack && (
            <div className="vpick-card">
              <div className="vc-title">{pack.name}</div>
              <div className="vc-text">{t(pack.description)}</div>
              <div className="vc-chips">
                <span>{pack.minecraft}</span>
                <span>{LOADER_LABEL[pack.loader]}</span>
                <span>{pack.mods.length}{' '}{t("модов")}</span>
              </div>
              <button
                className="vc-btn"
                onClick={() => {
                  onLoader('pack')
                  setOpen(false)
                }}
              >
                {isPack ? t("Выбрано") : t("Играть с модпаком")}
              </button>
            </div>
          )}

          {tab === 'optifine' && (
            <div className="vpick-card">
              <div className="vc-title">OptiFine</div>
              <div className="vc-text">
                {t("Автор OptiFine запрещает скачивать его сторонними программами — только с его сайта. Готовая замена в один клик:")}
                <b> Sodium + Iris</b>{' '}{t("на Fabric — та же оптимизация, шейдеры и обычно больше FPS.")}
              </div>
              <button
                className="vc-btn"
                onClick={() => {
                  onOptifine()
                  setOpen(false)
                }}
              >
                {t("Поставить Sodium + Iris")}
              </button>
              <button className="vc-link" onClick={() => window.teaming.openLink('https://optifine.net/downloads')}>
                {t("Открыть сайт OptiFine →")}
              </button>
            </div>
          )}

          {['vanilla', 'fabric', 'forge', 'neoforge', 'quilt'].includes(tab) && (
            <>
              <div className="vpick-search">
                <Search size={15} />
                <input autoFocus placeholder={t("Найти версию")} value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
              <div className="vpick-list">
                {list.map((v) => (
                  <button key={v.id} className={`vpick-item ${v.id === selected && tab === loader ? 'sel' : ''}`} onClick={() => pick(v.id)}>
                    <span className="vi-id">{v.id}</span>
                    <span className={`vi-type t-${v.type}`}>{tab === 'vanilla' ? TYPE_LABEL[v.type] || v.type : LOADER_LABEL[tab]}</span>
                    <span className="vi-inst">{tab === 'vanilla' && installed.includes(v.id) && <Check size={13} />}</span>
                  </button>
                ))}
                {!list.length && <div className="vpick-empty">{support ? t("Ничего не нашлось") : t("Загружаю список…")}</div>}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

export default function PlayBar({ settings, update, versions, installed, latest, selected, support, pack, inst, game, progress, onPlay, onKill, onOptifine, skinVer, onSkin }) {
  const preparing = game.state === 'preparing'
  const running = game.state === 'running'
  const [beam, setBeam] = useState(0)
  const loader = settings.loader === 'inst' && !inst ? 'vanilla' : settings.loader || 'vanilla'
  const coreLoader = loader === 'inst' ? inst.loader : loader

  let pct = null
  if (progress?.totalBytes) pct = Math.min(1, progress.bytes / progress.totalBytes)
  else if (progress?.total) pct = progress.done / progress.total

  const play = () => {
    setBeam(Date.now())
    onPlay()
  }

  const ready =
    loader === 'pack' ? t("Модпак скачается при запуске, если нужно") : coreLoader !== 'vanilla' ? t("{0} поставится сам", [LOADER_LABEL[coreLoader]]) : installed.includes(loader === 'inst' ? inst.mc : selected) ? t("Готово к запуску") : t("Скачается при первом запуске")

  return (
    <div className="playbar">
      <div className="pb-cell pb-player">
        <button className="pb-skin" onClick={onSkin} title={t("Скин")}>
          <LedHead name={settings.username} busy={preparing} skinVer={skinVer} />
          <span className="pb-skin-tag">{t("Скин")}</span>
        </button>
        <div>
          <span className="label">{t("Игрок")}</span>
          <input
            className={`pb-nick ${/^[A-Za-z0-9_]{3,16}$/.test(settings.username || '') ? '' : 'need'}`}
            value={settings.username}
            placeholder={t("Твой ник")}
            maxLength={16}
            spellCheck={false}
            onChange={(e) => update({ username: e.target.value.replace(/[^A-Za-z0-9_]/g, '') })}
          />
        </div>
      </div>

      <div className="pb-cell">
        <VersionPicker
          versions={versions}
          installed={installed}
          latest={latest}
          selected={selected}
          loader={loader}
          support={support}
          pack={pack}
          inst={inst}
          onPick={(id) => update({ version: id })}
          onLoader={(l) => update({ loader: l })}
          onOptifine={onOptifine}
        />
      </div>

      <div className="pb-cell pb-status">
        {preparing ? (
          <>
            <LoaderOrb pct={pct} stage={progress?.stage} />
            <div className="pb-status-body">
              <span className="label">{STAGE_LABEL[progress?.stage] || t("Подготовка")}</span>
              <div className="pb-status-text">{progress?.text || t("Подготовка…")}</div>
              <div className="pb-line">
                <div style={{ width: `${((pct ?? 0) * 100).toFixed(1)}%` }} />
              </div>
              {progress?.totalBytes > 0 && (
                <div className="pb-sub">
                  {fmtMb(progress.bytes)} / {fmtMb(progress.totalBytes)}{' '}{t("МБ")}
                </div>
              )}
            </div>
          </>
        ) : running ? (
          <div className="pb-running">
            <span className="live-dot" />{' '}{t("Minecraft запущен")}
          </div>
        ) : (
          <div className="pb-ready">
            <span className="label">{t("Статус")}</span>
            <div>{ready}</div>
          </div>
        )}
      </div>

      <div className="play-wrap">
        <div key={beam} className={`beam ${beam ? 'fire' : ''}`} />
        {running ? (
          <button className="play stop" onClick={onKill}>
            <span className="play-label">{t("Закрыть игру")}</span>
            <span className="play-arrow">■</span>
          </button>
        ) : (
          <button className={`play ${preparing ? 'busy' : ''}`} onClick={play} disabled={preparing || (!selected && loader !== 'pack')}>
            {preparing && <span className="play-fill" style={{ width: `${(pct ?? 0) * 100}%` }} />}
            <span className="play-label">{preparing ? (pct != null ? `${Math.round(pct * 100)}%` : t("Загрузка")) : t("Играть")}</span>
            {!preparing && <span className="play-arrow">→</span>}
          </button>
        )}
      </div>
    </div>
  )
}
