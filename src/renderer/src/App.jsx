import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import DotField from './fx/DotField.jsx'
import Snow from './fx/Snow.jsx'
import Aurora from './fx/Aurora.jsx'
import WinterScene from './fx/WinterScene.jsx'
import Garland from './fx/Garland.jsx'
import { applyTheme, savedTheme } from './theme.js'
import { setFxPaused } from './fx/frameGate.js'
import WhatsNew from './components/WhatsNew.jsx'
import { newSince } from './whatsnew.js'
import Header from './components/Header.jsx'
import PlayBar from './components/PlayBar.jsx'
import LaunchFlash from './components/LaunchFlash.jsx'
import Home from './pages/Home.jsx'
import Settings from './pages/Settings.jsx'
import Mods from './pages/Mods.jsx'
import Versions from './pages/Versions.jsx'
import { LOADER_LABEL } from './components/PlayBar.jsx'
import Console from './pages/Console.jsx'
import { t, getLang, setLang, LANGS } from '../../shared/i18n/index.js'

// редактор скина тянет за собой 3D-движок — загружаем только при открытии вкладки
const Skin = lazy(() => import('./pages/Skin.jsx'))

const api = window.teaming
const MAX_LOG = 4000

export default function App() {
  const [page, setPage] = useState('home')
  const [skinVer, setSkinVer] = useState(0)
  const [brand, setBrand] = useState(null)
  const [system, setSystem] = useState(null)
  const [settings, setSettings] = useState(null)
  const [versions, setVersions] = useState(null)
  const [support, setSupport] = useState(null)
  const [insts, setInsts] = useState(null)
  const [openInst, setOpenInst] = useState(null) // открытая страница версии на вкладке «Версии»
  const [catalogPreset, setCatalogPreset] = useState(null)
  const [game, setGame] = useState({ state: 'idle' })
  const [progress, setProgress] = useState(null)
  const [logs, setLogs] = useState([])
  const [toast, setToast] = useState(null)
  // «Что нового»: один раз после обновления — всё, что вышло с последней увиденной версии
  const [wn, setWn] = useState(null)
  const wnChecked = useRef(false)
  const [flash, setFlash] = useState(false)
  const saveTimer = useRef(null)
  const unsaved = useRef(null) // настройки, которые ещё не записаны на диск
  const prevState = useRef('idle')

  const showToast = (kind, text, actions, ms = 6000) => {
    const id = Date.now()
    setToast({ kind, text, id, actions })
    setTimeout(() => setToast((t) => (t?.id === id ? null : t)), ms)
  }
  const CRASH = {
    memory: () => t("Игре не хватило памяти — прибавь «Оперативную память» в настройках"),
    native: () => t("Вылет Java или драйвера видеокарты — попробуй обновить драйвер видеокарты"),
    crash: (c) => t("Игра вылетела: {0}", [c.cause || '?'])
  }
  const crashToast = (c) =>
    showToast('error', CRASH[c.kind](c), [
      [t("Открыть отчёт"), () => api.crash.open()],
      [t("Скопировать отчёт"), () => api.crash.copy().then((ok) => ok && showToast('ok', t("Отчёт скопирован — отправь его админу")))]
    ], 20000)

  const fireFlash = () => {
    setFlash(true)
    setTimeout(() => setFlash(false), 1700)
  }

  useEffect(() => {
    api.brand().then(setBrand)
    api.system().then(setSystem)
    api.settings.get().then((s) => {
      // язык хранится в настройках (переживает переустановку) и дублируется в localStorage — чтобы окно сразу открывалось на нём
      // язык, которого больше нет в лаунчере, заменяем на системный (ru или en)
      const known = LANGS.some((l) => l.id === s.lang)
      if (known && s.lang !== getLang()) {
        setLang(s.lang)
        return location.reload()
      }
      if (!known) api.settings.set({ ...s, lang: getLang() })
      setSettings(s)
    })
    api.versions().then(setVersions)
    api.loaders().then(setSupport)
    reloadInsts()
    window.__debug = { ...(window.__debug || {}), flash: fireFlash, loader: (l) => update({ loader: l }), setTheme: (th) => setSettings((x) => ({ ...x, theme: th })) }

    const offs = [
      api.game.onProgress(setProgress),
      api.game.onState((s) => {
        setGame(s)
        if (s.state === 'running' && prevState.current !== 'running') fireFlash()
        prevState.current = s.state
        if (s.state !== 'preparing') setProgress(null)
        if (s.error) showToast('error', s.error)
        else if (s.state === 'idle' && s.crash) crashToast(s.crash)
        else if (s.state === 'idle' && s.code && s.code !== 0) showToast('error', t("Игра завершилась с кодом {0} — смотри консоль", [s.code]))
        if (s.state === 'idle') api.versions().then(setVersions)
        if (s.state === 'idle') reloadInsts() // время игры
      }),
      api.game.onLog((chunk) =>
        setLogs((prev) => {
          const next = prev.concat(chunk.split(/\r?\n/).filter(Boolean))
          return next.length > MAX_LOG ? next.slice(-MAX_LOG) : next
        })
      )
    ]
    // интернет появился — списки версий и загрузчиков могли не загрузиться при старте
    const online = () => {
      api.versions().then(setVersions)
      api.loaders().then(setSupport)
    }
    window.addEventListener('online', online)
    window.addEventListener('beforeunload', saveNow)
    return () => {
      offs.forEach((f) => f())
      window.removeEventListener('online', online)
      window.removeEventListener('beforeunload', saveNow)
    }
  }, [])

  const reloadInsts = () => api.inst.list().then((r) => r.ok && setInsts(r.list))

  /** Записать настройки сейчас, не дожидаясь паузы: перед запуском игры и закрытием окна. */
  const saveNow = async () => {
    clearTimeout(saveTimer.current)
    const next = unsaved.current
    unsaved.current = null
    if (next) await api.settings.set(next)
  }
  const update = (patch) => {
    setSettings((s) => {
      const next = { ...s, ...patch }
      unsaved.current = next
      clearTimeout(saveTimer.current)
      saveTimer.current = setTimeout(saveNow, 300)
      return next
    })
  }
  const switchLang = async (lang) => {
    setLang(lang)
    unsaved.current = { ...(unsaved.current || settings), lang }
    await saveNow()
    location.reload()
  }
  const closeGame = async () => {
    if ((await api.game.kill()) === 'closing') showToast('ok', t("Прошу игру закрыться — она сохранит мир. Если зависла, нажми ещё раз"))
  }

  const visibleVersions = useMemo(() => {
    if (!versions || !settings) return []
    return versions.versions.filter(
      (v) =>
        v.type === 'release' ||
        versions.installed.includes(v.id) ||
        (settings.showSnapshots && v.type === 'snapshot') ||
        (settings.showOld && (v.type === 'old_beta' || v.type === 'old_alpha'))
    )
  }, [versions, settings])

  const selected = settings?.version || versions?.latest?.release
  const busy = game.state !== 'idle'
  // оформление: из настроек (переживает переустановку), до их загрузки — из памяти окна
  const theme = settings?.theme || savedTheme()
  useEffect(() => {
    applyTheme(theme)
  }, [theme])
  useEffect(() => {
    setFxPaused(game.state === 'running')
  }, [game.state])
  useEffect(() => {
    if (!settings || wnChecked.current) return
    wnChecked.current = true
    api.update.state().then((st) => {
      const cur = st?.version
      if (!cur) return
      let seen = settings.whatsNewSeen
      // окна ещё не было: у тех, кто уже играл, покажем последние крупные новинки; у новых игроков — ничего
      if (!seen) seen = settings.username ? '0.1.13' : cur
      const entries = newSince(seen, cur)
      if (entries.length) setWn({ entries, current: cur })
      else if (settings.whatsNewSeen !== cur) update({ whatsNewSeen: cur })
    })
    window.__debug = { ...(window.__debug || {}), whatsNew: (since = '0') => api.update.state().then((st) => setWn({ entries: newSince(since, st.version), current: st.version })) }
  }, [settings])
  const openWhatsNew = () => api.update.state().then((st) => setWn({ entries: newSince('0', st.version), current: st.version }))
  const closeWhatsNew = () => {
    update({ whatsNewSeen: wn.current })
    setWn(null)
  }
  const pack = brand?.modpack || null
  // своя сборка (из «Сборок» или модпака из каталога); пропала — возвращаемся к ванили
  const instMeta = settings?.loader === 'inst' ? insts?.find((i) => i.key === settings.instance && i.kind === 'custom') : null
  const loader =
    settings?.loader === 'inst' && (!settings.instance || (insts && !instMeta)) ? 'vanilla' : settings?.loader || 'vanilla'
  const profile = loader === 'pack' ? { pack: true } : loader === 'inst' ? { inst: settings.instance } : { mc: selected, loader }
  const ctx =
    loader === 'pack' ? { mc: pack?.minecraft, loader: pack?.loader, pack: true } : loader === 'inst' ? { mc: instMeta?.mc, loader: instMeta?.loader || 'vanilla' } : { mc: selected, loader }
  const selectedKey = loader === 'pack' ? pack?.id || 'teaming-pack' : loader === 'inst' ? settings.instance : `${selected}-${loader}`
  const labelOf = (p) => {
    if (p.pack) return pack ? `${pack.name} · ${pack.minecraft}` : t("Модпак")
    if (p.inst) {
      const i = insts?.find((x) => x.key === p.inst)
      return i ? `${i.name} · ${i.mc}` : p.inst
    }
    return `${p.mc} · ${LOADER_LABEL[p.loader]}`
  }
  const selectInst = (i) =>
    i.kind === 'pack' ? update({ loader: 'pack' }) : i.kind === 'custom' ? update({ loader: 'inst', instance: i.key }) : update({ loader: i.loader, version: i.mc })
  const releases = visibleVersions.filter((v) => v.type === 'release').map((v) => v.id)

  const launch = async (withServer, override) => {
    if (!selected && !withServer && !override && !profile.pack) return
    // ник привязывается к этому компьютеру при первом входе на сервер
    if (!/^[A-Za-z0-9_]{3,16}$/.test(settings?.username || '')) return showToast('error', t("Введи ник: 3–16 символов, латиница, цифры и _"))
    const p = override || profile
    setLogs((l) => l.concat(t("──────── Запуск {0} ────────", [withServer && brand.server ? brand.server.name : labelOf(p)])))
    const server = withServer && brand?.server ? { address: brand.server.address, port: brand.server.port } : null
    await saveNow() // ник, введённый только что, должен попасть в игру
    const res = await api.game.launch(p, server)
    if (!res.ok && res.error) showToast('error', res.error)
  }

  // выбрать загрузчик; если текущая версия им не поддерживается — взять свежую поддерживаемую
  const switchLoader = (l) => {
    const ok = (id) => l === 'vanilla' || support?.[l]?.includes(id)
    const mc = ok(selected) ? selected : visibleVersions.find((v) => v.type === 'release' && ok(v.id))?.id
    update({ loader: l, ...(mc ? { version: mc } : {}) })
    return mc
  }

  const installOptifineAlt = async () => {
    const mc = switchLoader('fabric')
    if (!mc) return showToast('error', t("Fabric пока недоступен — проверь интернет"))
    showToast('ok', t("Ставлю Sodium + Iris для {0}…", [mc]))
    const p = { mc, loader: 'fabric' }
    for (const id of ['sodium', 'iris']) {
      const r = await api.mods.install({ source: 'modrinth', id, profile: p })
      if (!r.ok) return showToast('error', r.error)
    }
    showToast('ok', t("Sodium + Iris установлены для {0} · Fabric", [mc]))
  }

  return (
    <div className="app">
      <DotField boost={busy ? 1 : page === 'home' ? 0 : -0.55} />
      {theme === 'newyear' && <Aurora />}
      {theme === 'newyear' && <Snow />}
      {theme === 'newyear' && settings && brand && <Garland />}
      {theme === 'newyear' && settings && brand && <WinterScene active={page === 'home'} />}
      {!settings || !brand ? (
        <div className="boot label">{t("teaming / загрузка")}</div>
      ) : (
        <>
          <Header page={page} setPage={(p) => (setCatalogPreset(null), setPage(p))} running={game.state === 'running'} busy={busy} />
          <main className="content">
            <div className="page" key={page}>
              {page === 'home' && (
                <Home theme={theme}
                  brand={brand}
                  busy={busy}
                  selected={ctx.mc}
                  onPlayServer={() => launch(true)}
                />
              )}
              {page === 'versions' && (
                <Versions
                  insts={insts}
                  reload={reloadInsts}
                  selectedKey={selectedKey}
                  openKey={openInst}
                  setOpenKey={setOpenInst}
                  settings={settings}
                  system={system}
                  releases={releases}
                  support={support}
                  busy={busy}
                  onSelect={selectInst}
                  onPlay={(p) => launch(false, p)}
                  onCatalog={(i, preset) => {
                    // каталог ставит в выбранную сборку — выбираем открытую версию и переходим
                    selectInst(i)
                    setCatalogPreset({ ...preset })
                    setPage('mods')
                  }}
                  toast={showToast}
                />
              )}
              {page === 'mods' && (
                <Mods
                  brand={brand}
                  profile={profile}
                  profileLabel={labelOf(profile)}
                  ctx={ctx}
                  busy={busy}
                  onPlayPack={() => launch(false, { pack: true })}
                  toast={showToast}
                  releases={releases}
                  preset={catalogPreset}
                  insts={insts}
                  selectedKey={selectedKey}
                  onModpack={async (key) => {
                    await reloadInsts()
                    selectInst({ key, kind: 'custom' })
                    setOpenInst(key)
                    setPage('versions')
                  }}
                />
              )}
              {page === 'skin' && (
                <Suspense fallback={<div className="spinner" />}>
                  <Skin toast={showToast} onSaved={() => setSkinVer((v) => v + 1)} />
                </Suspense>
              )}
              {page === 'settings' && <Settings settings={settings} update={update} system={system} busy={busy} onWhatsNew={openWhatsNew} onLang={switchLang} />}
              {page === 'console' && <Console logs={logs} clear={() => setLogs([])} running={game.state === 'running'} />}
            </div>
            <PlayBar
              settings={settings}
              update={update}
              versions={visibleVersions}
              installed={versions?.installed || []}
              latest={versions?.latest}
              selected={selected}
              support={support}
              pack={pack}
              inst={loader === 'inst' ? instMeta : null}
              game={game}
              progress={progress}
              onPlay={() => launch(false)}
              onKill={closeGame}
              onOptifine={installOptifineAlt}
              skinVer={skinVer}
              onSkin={() => setPage('skin')}
            />
          </main>
          {wn && <WhatsNew entries={wn.entries} current={wn.current} onClose={closeWhatsNew} />}
          {flash && <LaunchFlash version={labelOf(profile)} username={settings.username} />}
        </>
      )}
      {toast && (
        <div className={`toast ${toast.kind}`} key={toast.id} onClick={() => setToast(null)}>
          {toast.text}
          {toast.actions && (
            <span className="toast-actions">
              {toast.actions.map(([label, fn]) => (
                <button key={label} className="btn" onClick={(e) => (e.stopPropagation(), fn())}>
                  {label}
                </button>
              ))}
            </span>
          )}
        </div>
      )}
    </div>
  )
}
