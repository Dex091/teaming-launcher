import { useEffect, useRef, useState } from 'react'
import { Folder, X, Search } from '../icons.jsx'
import { LOADER_LABEL } from '../components/PlayBar.jsx'
import { ModIcon, fmtDate, instLabel } from '../components/Catalog.jsx'
import Installed from '../components/Installed.jsx'
import NumInput from '../components/NumInput.jsx'
import serverIcon from '../assets/server-icon.png'
import { t } from '../../../shared/i18n/index.js'

const api = window.teaming
const OVERRIDABLE = ['ramMax', 'ramMin', 'width', 'height', 'fullscreen', 'javaPath', 'jvmArgs']
/** Аватарка версии: своя иконка (модпак из каталога), иконка сервера у нашего пака, иначе плитка цвета загрузчика. */
function InstAvatar({ inst, big }) {
  const [bad, setBad] = useState(false)
  const src = inst.icon || (inst.kind === 'pack' ? serverIcon : null)
  if (src && !bad) return <img className={`mod-icon${big ? ' big' : ''}`} src={src} alt="" onError={() => setBad(true)} />
  const custom = inst.kind === 'custom'
  // у своей сборки цвет из названия — у каждой свой и не меняется
  const hue = [...(inst.name || inst.key)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7)
  const text = custom
    ? (inst.name || '?')
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0])
        .join('')
        .toUpperCase()
    : inst.mc
  return (
    <div className={`inst-ava ${custom ? "" : "l-" + inst.loader}${big ? ' big' : ''}`} style={custom ? { '--h': hue } : null}>
      <span className={text.length > 4 ? 'long' : ''}>{text}</span>
    </div>
  )
}

const gb = (mb) => (mb / 1024).toFixed(mb % 1024 ? 1 : 0)

export function fmtPlaytime(ms) {
  if (!ms || ms < 60000) return ms ? t("меньше минуты") : t("ещё не играл")
  const h = Math.floor(ms / 3.6e6)
  const m = Math.floor((ms % 3.6e6) / 6e4)
  return h ? t("{0} ч {1} мин", [h, m]) : t("{0} мин", [m])
}

/** Настройки версии: пока не трогал — общие; первое изменение делает их своими только для этой версии. */
function InstSettings({ inst, global, system, onSaved }) {
  const [own, setOwn] = useState(inst.settings || null)
  const [name, setName] = useState(inst.name || '')
  const timer = useRef(null)
  const nameTimer = useRef(null) // свой таймер: иначе правка настроек сразу после названия теряла название
  const s = own || Object.fromEntries(OVERRIDABLE.map((k) => [k, global[k]]))
  const save = (next) => {
    setOwn(next)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => api.inst.update({ key: inst.key, mc: inst.mc, loader: inst.loader, settings: next }).then(onSaved), 350)
  }
  const set = (patch) => save({ ...s, ...patch })
  const maxRam = Math.max(2048, Math.floor(((system?.totalMb || 8192) * 0.75) / 512) * 512)

  return (
    <div className="inst-settings">
      <div className="row">
        <div>
          <div className="row-label">{own ? t("Свои настройки этой версии") : t("Сейчас общие настройки")}</div>
          <div className="row-hint">{t("Изменения здесь касаются только этой версии — другие не затронет")}</div>
        </div>
        {own && (
          <button
            className="btn"
            onClick={() => {
              setOwn(null)
              clearTimeout(timer.current)
              api.inst.update({ key: inst.key, mc: inst.mc, loader: inst.loader, settings: null }).then(onSaved)
            }}
          >
            {t("Сбросить к общим")}
          </button>
        )}
      </div>
      {inst.kind === 'custom' && (
        <div className="row">
          <div className="row-label">{t("Название")}</div>
          <input
            className="input"
            style={{ maxWidth: 320 }}
            value={name}
            maxLength={60}
            onChange={(e) => {
              setName(e.target.value)
              const name = e.target.value
              clearTimeout(nameTimer.current)
              nameTimer.current = setTimeout(() => api.inst.update({ key: inst.key, name }).then(onSaved), 500)
            }}
          />
        </div>
      )}
      <div className="row col">
        <div className="row-split">
          <div className="row-label">{t("Оперативная память")}</div>
          <div className="ram-value">
            <b>{gb(s.ramMax)}</b>{' '}{t("ГБ")}
          </div>
        </div>
        <input
          type="range"
          className="slider"
          min={1024}
          max={maxRam}
          step={512}
          value={Math.min(s.ramMax, maxRam)}
          style={{ '--p': `${((Math.min(s.ramMax, maxRam) - 1024) / (maxRam - 1024)) * 100}%` }}
          onChange={(e) => set({ ramMax: +e.target.value, ramMin: Math.min(s.ramMin, +e.target.value) })}
        />
      </div>
      <div className="row">
        <div className="row-label">{t("Разрешение окна")}</div>
        <div className="res">
          <NumInput value={s.width} min={320} aria-label={t("Ширина")} onChange={(width) => width !== s.width && set({ width })} />
          <span className="muted">×</span>
          <NumInput value={s.height} min={240} aria-label={t("Высота")} onChange={(height) => height !== s.height && set({ height })} />
        </div>
      </div>
      <label className="row toggle-row">
        <div className="row-label">{t("Полноэкранный режим")}</div>
        <button type="button" className={`toggle ${s.fullscreen ? 'on' : ''}`} onClick={() => set({ fullscreen: !s.fullscreen })}>
          <span />
        </button>
      </label>
      <div className="row col">
        <div className="row-label">{t("Путь к Java")}</div>
        <input className="input mono" placeholder={t("авто")} value={s.javaPath || ''} onChange={(e) => set({ javaPath: e.target.value })} />
      </div>
      <div className="row col">
        <div className="row-label">{t("Дополнительные аргументы JVM")}</div>
        <input className="input mono" placeholder="-XX:+UseG1GC" value={s.jvmArgs || ''} onChange={(e) => set({ jvmArgs: e.target.value })} />
      </div>
    </div>
  )
}

/** Миры версии; у каждого — свои датапаки. */
function Worlds({ inst, ctx, toast, onFindDatapacks }) {
  const [worlds, setWorlds] = useState(null)
  const [open, setOpen] = useState(null)
  const load = () => api.inst.worlds({ profile: inst.profile }).then((r) => setWorlds(r.ok ? r.worlds : []))
  useEffect(() => {
    load()
  }, [inst.key])
  if (!worlds) return <div className="spinner" />
  if (!worlds.length) return <div className="mods-empty">{t("Миров пока нет — зайди в эту версию и создай мир.")}</div>
  return (
    <div className="mod-list">
      {worlds.map((w) => (
        <div key={w.id} className={`inst ${open === w.id ? 'sel' : ''}`}>
          <div className="mod-row click" onClick={() => setOpen(open === w.id ? null : w.id)}>
            <ModIcon src={w.icon} title={w.id} />
            <div className="mod-body">
              <div className="mod-title">{w.id}</div>
              <div className="mod-sub">
                {t("последний запуск {0}", [fmtDate(w.played)])} · {t("датапаков: {0}", [w.datapacks])}
              </div>
            </div>
            <button className="btn" onClick={(e) => (e.stopPropagation(), onFindDatapacks(w.id))}>
              <Search size={14} /> {t("Найти датапаки")}
            </button>
            <button className="icon-btn" title={t("Папка")} onClick={(e) => (e.stopPropagation(), api.openInstance(inst.profile, `saves/${w.id}`))}>
              <Folder size={15} />
            </button>
          </div>
          {open === w.id && (
            <div className="world-packs">
              <Installed profile={inst.profile} ctx={ctx} toast={toast} only="datapack" world={w.id} />
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

function NewInstance({ releases, support, onCreated, toast }) {
  const [name, setName] = useState('')
  const [mc, setMc] = useState(releases[0] || '')
  const [loader, setLoader] = useState('fabric')
  const ok = (l) => l === 'vanilla' || support?.[l]?.includes(mc)
  const create = async () => {
    const r = await api.inst.create({ name: name.trim() || `${mc} ${LOADER_LABEL[loader]}`, mc, loader })
    if (!r.ok) return toast('error', r.error)
    setName('')
    onCreated(r.key)
  }
  return (
    <div className="inst-new">
      <input className="input" placeholder={t("Название сборки")} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
      <select className="input sel" value={mc} onChange={(e) => setMc(e.target.value)}>
        {releases.map((v) => (
          <option key={v} value={v}>
            {v}
          </option>
        ))}
      </select>
      <select className="input sel" value={loader} onChange={(e) => setLoader(e.target.value)}>
        {['vanilla', 'fabric', 'forge', 'neoforge', 'quilt'].map((l) => (
          <option key={l} value={l} disabled={!ok(l)}>
            {LOADER_LABEL[l]}
          </option>
        ))}
      </select>
      <button className="btn install" disabled={!mc || !ok(loader)} onClick={create}>
        {t("Создать")}
      </button>
    </div>
  )
}

function InstancePage({ inst, selected, busy, settings, system, toast, onBack, onSelect, onPlay, onDeleted, onSaved, onCatalog }) {
  const [tab, setTab] = useState('content')
  const [confirm, setConfirm] = useState(false)
  const ctx = { mc: inst.mc, loader: inst.loader, pack: inst.kind === 'pack' }
  const vanilla = inst.kind !== 'custom' && inst.loader === 'vanilla'
  const remove = async () => {
    if (!confirm) return setConfirm(true)
    const r = await api.inst.remove({ key: inst.key })
    if (!r.ok) return toast('error', r.error)
    onDeleted()
  }
  return (
    <>
      <button className="link-btn proj-back" onClick={onBack}>
        {t("← Все версии")}
      </button>
      <div className="proj-head">
        <InstAvatar inst={inst} big />
        <div className="proj-info">
          <h2>
            {instLabel(inst)} {inst.kind === 'pack' && <span className="tag brand">★ {t("наш модпак")}</span>}
          </h2>
          <div className="mod-sub">
            Minecraft {inst.mc} · {LOADER_LABEL[inst.loader] || inst.loader}
            {inst.modCount ? <> · {t("{0} модов", [inst.modCount])}</> : null}
          </div>
          <div className="mod-sub">
            {t("В игре: {0}", [fmtPlaytime(inst.playtime)])}
            {inst.lastPlayed ? <> · {t("последний запуск {0}", [fmtDate(inst.lastPlayed)])}</> : null}
          </div>
        </div>
        <div className="proj-actions">
          <button className="btn install" disabled={busy} onClick={() => onPlay(inst.profile)}>
            {t("Играть")}
          </button>
          <div className="pack-row">
            <button className={`btn ${selected ? 'on' : ''}`} disabled={selected} onClick={() => onSelect(inst)}>
              {selected ? t("Выбрана") : t("Выбрать")}
            </button>
            <button className="icon-btn" title={t("Папка")} onClick={() => api.openInstance(inst.profile, '')}>
              <Folder size={15} />
            </button>
            {inst.kind !== 'pack' && (
              <button className={`btn del-btn ${confirm ? 'on' : ''}`} onClick={remove} onMouseLeave={() => setConfirm(false)}>
                <X size={14} /> {confirm ? t("Точно удалить?") : t("Удалить")}
              </button>
            )}
          </div>
        </div>
      </div>
      {confirm && (
        <div className="cat-target warn">
          {vanilla
            ? t("Нажми ещё раз — удалятся файлы версии {0}. Миры останутся: у ванильных версий они общие", [inst.mc])
            : t("Нажми ещё раз, чтобы удалить сборку вместе с мирами")}
        </div>
      )}
      <div className="cat-top">
        <div className="tabs">
          {[
            ['content', t("Контент")],
            ['worlds', t("Миры")],
            ['settings', t("Настройки")]
          ].map(([id, l]) => (
            <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
              {l}
            </button>
          ))}
        </div>
        {tab === 'content' && (
          <button className="btn" onClick={() => onCatalog({ type: 'mod' })}>
            <Search size={14} /> {t("Найти в каталоге")}
          </button>
        )}
      </div>
      {tab === 'content' && <Installed profile={inst.profile} ctx={ctx} toast={toast} />}
      {tab === 'worlds' && <Worlds inst={inst} ctx={ctx} toast={toast} onFindDatapacks={(world) => onCatalog({ type: 'datapack', world })} />}
      {tab === 'settings' && <InstSettings inst={inst} global={settings} system={system} onSaved={onSaved} />}
    </>
  )
}

/** Вкладка «Версии»: все сборки как в Modrinth — у каждой свой контент, миры и настройки. */
export default function Versions({ insts, reload, selectedKey, openKey, setOpenKey, settings, system, releases, support, busy, onSelect, onPlay, onCatalog, toast }) {
  const [adding, setAdding] = useState(false)
  useEffect(() => {
    reload()
  }, [])
  const open = insts?.find((i) => i.key === openKey)
  const total = (insts || []).reduce((s, i) => s + (i.playtime || 0), 0)

  return (
    <div className="mods-page">
      <div className="page-head">
        <h1>
          <span className="idx">02</span>
          {t("Версии")}
        </h1>
      </div>
      <section className="mods-panel">
        {!insts ? (
          <div className="spinner" />
        ) : open ? (
          <InstancePage
            key={open.key}
            inst={open}
            selected={open.key === selectedKey}
            busy={busy}
            settings={settings}
            system={system}
            toast={toast}
            onBack={() => setOpenKey(null)}
            onSelect={onSelect}
            onPlay={onPlay}
            onSaved={reload}
            onDeleted={() => (setOpenKey(null), reload())}
            onCatalog={(preset) => onCatalog(open, preset)}
          />
        ) : (
          <>
            <div className="cat-top">
              <div className="muted">{t("Всего в игре: {0}", [fmtPlaytime(total)])}</div>
              <button className="btn" onClick={() => setAdding((a) => !a)}>
                {adding ? t("Отмена") : t("+ Новая сборка")}
              </button>
            </div>
            {adding && (
              <NewInstance
                releases={releases}
                support={support}
                toast={toast}
                onCreated={async (key) => {
                  setAdding(false)
                  await reload()
                  setOpenKey(key)
                }}
              />
            )}
            {!insts.length && <div className="mods-empty">{t("Сборок пока нет — выбери версию внизу и нажми «Играть» или создай свою.")}</div>}
            <div className="cards">
              {insts.map((i) => (
                <div key={i.key} className={`card-mod inst-card ${i.key === selectedKey ? 'sel' : ''}`} onClick={() => setOpenKey(i.key)}>
                  <div className="cm-head">
                    <InstAvatar inst={i} />
                    <div className="mod-body">
                      <div className="mod-title clamp1">{instLabel(i)}</div>
                      <div className="mod-author">
                        {i.mc} · {LOADER_LABEL[i.loader] || i.loader}
                        {i.modCount ? ` · ${t("{0} модов", [i.modCount])}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="cm-tags">
                    {i.kind === 'pack' && <span className="tag brand">★ {t("наш модпак")}</span>}
                    {i.kind === 'custom' && <span className="tag">{t("своя")}</span>}
                    {i.settings && <span className="tag">{t("свои настройки")}</span>}
                    {i.key === selectedKey && <span className="tag ok">✓ {t("Выбрана")}</span>}
                  </div>
                  <div className="cm-foot">
                    <span className="mod-dl">{fmtPlaytime(i.playtime)}</span>
                    <button className="btn install" disabled={busy} onClick={(e) => (e.stopPropagation(), onPlay(i.profile))}>
                      {t("Играть")}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  )
}
