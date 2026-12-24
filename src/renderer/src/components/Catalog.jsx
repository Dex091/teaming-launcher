import { useEffect, useMemo, useRef, useState } from 'react'
import { Search, Check, External, X } from '../icons.jsx'
import { LOADER_LABEL } from './PlayBar.jsx'
import { mdToHtml, safeHtml } from '../markdown.js'
import { t, getLang } from '../../../shared/i18n/index.js'

const api = window.teaming

export const CONTENT_TYPES = [
  ['mod', () => t("Моды")],
  ['resourcepack', () => t("Ресурспаки")],
  ['shader', () => t("Шейдеры")],
  ['datapack', () => t("Датапаки")],
  ['modpack', () => t("Модпаки")]
]
const usesLoader = (type) => type === 'mod' || type === 'modpack'
const SORTS = [
  ['relevance', () => t("По релевантности")],
  ['downloads', () => t("По скачиваниям")],
  ['newest', () => t("Новые")],
  ['updated', () => t("Недавно обновлённые")]
]
const FILTER_LOADERS = ['fabric', 'forge', 'neoforge', 'quilt']
const LOADER_NAME = { ...LOADER_LABEL, neoforge: 'NeoForge', quilt: 'Quilt' }

export const instLabel = (i) => i.name || `${i.mc} · ${LOADER_LABEL[i.loader] || i.loader}`
export const fmtNum = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + t(" млн") : n >= 1e3 ? Math.round(n / 1e3) + t(" тыс") : String(n || 0))
export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString(getLang(), { day: 'numeric', month: 'short', year: 'numeric' }) : '')

export function ModIcon({ src, title, big }) {
  const [bad, setBad] = useState(false)
  const cls = `mod-icon${big ? ' big' : ''}`
  if (!src || bad) return <div className={`${cls} empty`}>{(title || '?')[0]}</div>
  return <img className={cls} src={src} alt="" onError={() => setBad(true)} />
}

/** Ссылки в описании открываем в браузере, а не в окне лаунчера. */
const openLinks = (e) => {
  const a = e.target.closest('a')
  if (!a) return
  e.preventDefault()
  if (a.href) api.openLink(a.href)
}

/** Кнопка установки с состояниями: ставлю / установлен / только с сайта. */
function InstallBtn({ state, has, disabled, onClick, label }) {
  if (state?.manual)
    return (
      <button className="btn" onClick={(e) => (e.stopPropagation(), api.openLink(state.manual))}>
        {t("Только с сайта →")}
      </button>
    )
  return (
    <button
      className={`btn install ${has ? 'done' : ''}`}
      disabled={has || state === 'busy' || disabled}
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
    >
      {state === 'busy' ? <span className="spinner sm" /> : has ? <Check size={14} /> : null}
      {state === 'busy' ? t("Ставлю") : has ? t("Установлен") : label || t("Установить")}
    </button>
  )
}

function ProjectPage({ hit, ctx, filters, installed, state, blocked, onInstall, onClose }) {
  const [p, setP] = useState(null)
  const [err, setErr] = useState(null)
  const [tab, setTab] = useState('about')
  const [versions, setVersions] = useState(null)
  const [allVersions, setAllVersions] = useState(false)
  const [shot, setShot] = useState(null)
  const type = hit.type
  // модпак ставится в новую сборку — версии по фильтрам каталога; остальное — под выбранную сборку
  const vf = type === 'modpack' ? filters : { mc: ctx.mc, loader: usesLoader(type) ? ctx.loader : undefined }

  useEffect(() => {
    api.mods.project({ source: hit.source, id: hit.id }).then((r) => (r.ok ? setP(r.project) : setErr(r.error)))
  }, [hit.id])
  useEffect(() => {
    if (tab !== 'versions') return
    let stale = false
    setVersions(null)
    api.mods
      .versions({ source: hit.source, id: hit.id, type, ...(allVersions ? {} : vf) })
      .then((r) => !stale && (r.ok ? setVersions(r.versions) : setErr(r.error)))
    return () => (stale = true)
  }, [tab, allVersions])

  const body = useMemo(() => (p ? safeHtml(p.html ? p.body : mdToHtml(p.body)) : ''), [p])
  const links = p
    ? [
        [t("Страница"), p.links.site],
        [t("Исходники"), p.links.source],
        [t("Ошибки"), p.links.issues],
        ['Wiki', p.links.wiki],
        ['Discord', p.links.discord]
      ].filter(([, u]) => u)
    : []

  return (
    <div className="proj">
      <button className="link-btn proj-back" onClick={onClose}>
        {t("← К каталогу")}
      </button>
      <div className="proj-head">
        <ModIcon src={p?.icon || hit.icon} title={hit.title} big />
        <div className="proj-info">
          <h2>{hit.title}</h2>
          <div className="mod-sub">
            {hit.author && <>{t("от {0}", [hit.author])} · </>}
            {fmtNum(p?.downloads ?? hit.downloads)}{' '}{t("скачиваний")}
            {(p?.updated || hit.updated) && <> · {t("обновлён {0}", [fmtDate(p?.updated || hit.updated)])}</>}
            {p?.license && <> · {p.license}</>}
          </div>
          <p>{p?.description || hit.description}</p>
          <div className="pack-chips">
            {(p?.categories || hit.categories || []).slice(0, 8).map((c) => (
              <span key={c}>{c}</span>
            ))}
          </div>
        </div>
        <div className="proj-actions">
          <InstallBtn state={state} has={installed} disabled={blocked} onClick={() => onInstall(hit)} label={type === 'modpack' ? t("Создать сборку") : null} />
          <div className="proj-links">
            {links.map(([l, u]) => (
              <button key={l} className="chip" onClick={() => api.openLink(u)}>
                {l} <External size={11} />
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="tabs proj-tabs">
        {[
          ['about', t("Описание")],
          ...(p?.gallery?.length ? [['gallery', t("Галерея · {0}", [p.gallery.length])]] : []),
          ['versions', t("Версии")]
        ].map(([id, l]) => (
          <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
            {l}
          </button>
        ))}
      </div>

      {err && <div className="mods-empty">{err}</div>}
      {!p && !err && <div className="spinner" />}
      {p && tab === 'about' && <div className="md" onClick={openLinks} dangerouslySetInnerHTML={{ __html: body || esc0(p.description) }} />}
      {p && tab === 'gallery' && (
        <div className="gallery">
          {p.gallery.map((g) => (
            <button key={g.url} className="shot" onClick={() => setShot(g)}>
              <img src={g.thumb} alt="" loading="lazy" />
              {g.title && <span>{g.title}</span>}
            </button>
          ))}
        </div>
      )}
      {tab === 'versions' && (
        <>
          <label className="row toggle-row ver-all">
            <div className="row-label">
              {allVersions
                ? t("Все версии")
                : vf.mc
                  ? t("Только для {0}", [[vf.mc, vf.loader && LOADER_NAME[vf.loader]].filter(Boolean).join(' · ')])
                  : t("Все версии")}
            </div>
            <button className={`toggle ${allVersions ? 'on' : ''}`} type="button" onClick={() => setAllVersions((v) => !v)}>
              <span />
            </button>
          </label>
          {!versions && !err && <div className="spinner" />}
          {versions && !versions.length && <div className="mods-empty">{t("Нет версий для этой сборки — включи «Все версии».")}</div>}
          <div className="mod-list">
            {versions?.slice(0, 60).map((v) => (
              <div key={v.id} className="mod-row ver-row">
                <span className={`tag rel-${v.type}`}>{v.type}</span>
                <div className="mod-body">
                  <div className="mod-title">{v.name}</div>
                  <div className="mod-sub">
                    {v.mc.slice(0, 4).join(', ')}
                    {v.mc.length > 4 ? '…' : ''} · {v.loaders.map((l) => LOADER_NAME[l] || l).join(', ')} · {fmtDate(v.date)}
                  </div>
                </div>
                <InstallBtn
                  state={state === 'busy' ? 'busy' : null}
                  has={false}
                  disabled={v.manual || state === 'busy' || blocked}
                  onClick={() => onInstall(hit, v.id)}
                  label={v.manual ? t("Только с сайта") : type === 'modpack' ? t("Создать сборку") : t("Поставить")}
                />
              </div>
            ))}
          </div>
        </>
      )}
      {shot && (
        <div className="shot-view" onClick={() => setShot(null)}>
          <img src={shot.url} alt="" />
          <button className="icon-btn">
            <X size={18} />
          </button>
        </div>
      )}
    </div>
  )
}
const esc0 = (s) => String(s || '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])

/**
 * Каталог Modrinth/CurseForge. ctx: { mc, loader, pack } выбранной сборки; releases — версии игры для фильтра.
 */
export default function Catalog({ profile: curProfile, profileLabel: curLabel, ctx: curCtx, selectedKey, insts, releases, curseforge, toast, onModpack, preset }) {
  // куда ставить: по умолчанию выбранная сборка; смена здесь не меняет то, что запускает «Играть»
  const [targetKey, setTargetKey] = useState(selectedKey)
  useEffect(() => setTargetKey(selectedKey), [selectedKey])
  const tgt = insts?.find((i) => i.key === targetKey)
  const profile = tgt ? tgt.profile : curProfile
  const ctx = tgt ? { mc: tgt.mc, loader: tgt.loader, pack: tgt.kind === 'pack' } : curCtx
  const profileLabel = tgt ? instLabel(tgt) : curLabel
  const [type, setType] = useState(preset?.type || 'mod')
  const [worlds, setWorlds] = useState([])
  const [world, setWorld] = useState(preset?.world || '')
  const [source, setSource] = useState('modrinth')
  const [query, setQuery] = useState('')
  const defaults = (ty) => (ty === 'modpack' ? { mc: '', loader: '' } : { mc: ctx.mc || '', loader: usesLoader(ty) && ctx.loader !== 'vanilla' ? ctx.loader : '' })
  const [filters, setFilters] = useState(defaults('mod'))
  const [cats, setCats] = useState([])
  const [catList, setCatList] = useState(null)
  const [catsOpen, setCatsOpen] = useState(false)
  const [sort, setSort] = useState('relevance')
  const [res, setRes] = useState(null)
  const [err, setErr] = useState(null)
  const [state, setState] = useState({}) // id -> 'busy' | {manual}
  const [more, setMore] = useState(false) // догружаем следующую страницу
  const [have, setHave] = useState(new Set())
  const [open, setOpen] = useState(null)
  const [prog, setProg] = useState(null)
  const timer = useRef(null)
  const ctxKey = JSON.stringify(profile)
  const noKey = source === 'curseforge' && !curseforge

  useEffect(() => api.mods.onProgress(setProg), [])
  // переход из «Версий»: сразу нужный тип и мир
  useEffect(() => {
    if (!preset) return
    setType(preset.type || 'mod')
    setWorld(preset.world || '')
  }, [preset])
  // датапак можно поставить прямо в мир выбранной сборки
  useEffect(() => {
    if (type !== 'datapack') return
    let stale = false
    api.inst.worlds({ profile }).then((r) => {
      if (stale) return
      const list = r.ok ? r.worlds : []
      setWorlds(list)
      setWorld((w) => (list.some((x) => x.id === w) ? w : list[0]?.id || ''))
    })
    return () => (stale = true)
  }, [type, ctxKey])
  const inWorld = type === 'datapack' ? world || undefined : undefined
  useEffect(() => {
    setFilters(defaults(type))
    setCats([])
    setOpen(null)
  }, [type, ctxKey])
  useEffect(() => {
    setCats([])
    setCatList(null)
    if (noKey) return
    let stale = false
    api.mods.categories({ source, type }).then((r) => !stale && setCatList(r.ok ? r.list : []))
    return () => (stale = true)
  }, [source, type])
  // что уже стоит в выбранной сборке — для отметки «Установлен»
  const target = [type, ctxKey, inWorld].join('|')
  const targetNow = useRef(target)
  targetNow.current = target
  const loadHave = () =>
    api.mods.list({ profile, type, world: inWorld }).then((r) => r.ok && targetNow.current === target && setHave(new Set(r.mods.map((m) => m.key).filter(Boolean))))
  useEffect(() => {
    setHave(new Set())
    if (type !== 'modpack') loadHave()
  }, [target])

  const search = { source, type, query, mc: filters.mc, loader: usesLoader(type) ? filters.loader : '', categories: cats, sort }
  const searchId = useRef(0)
  const load = async (offset = 0) => {
    // ответ на прежний запрос может прийти позже нового — его пропускаем
    const id = ++searchId.current
    setMore(offset > 0)
    const r = await api.mods.search({ ...search, offset })
    if (id !== searchId.current) return
    setMore(false)
    if (!r.ok) return setErr(r)
    setErr(null)
    setRes((prev) => (offset && prev ? { ...r, hits: [...prev.hits, ...r.hits] } : r))
  }
  useEffect(() => {
    if (noKey) return
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      setErr(null)
      setRes(null)
      load(0)
    }, query ? 380 : 0)
    return () => clearTimeout(timer.current)
  }, [JSON.stringify(search)])

  // куда ставим: мод — только в сборку с загрузчиком и не в наш модпак
  const blocked = type === 'mod' && (ctx.pack ? t("В наш модпак свои моды не ставятся — сервер не пустит. Создай свою сборку на вкладке «Версии».") : ctx.loader === 'vanilla' ? t("Моды ставятся только в сборку с Fabric или Forge — выбери её внизу или на вкладке «Версии».") : null)

  const install = async (h, version) => {
    setState((s) => ({ ...s, [h.id]: 'busy' }))
    const r = await api.mods.install({ source: h.source, id: h.id, version, type: h.type, profile, world: inWorld, mc: filters.mc || undefined, loader: filters.loader || undefined })
    if (r.ok) {
      setState((s) => ({ ...s, [h.id]: undefined }))
      if (h.type === 'modpack') {
        toast('ok', t("Сборка «{0}» готова", [r.name]))
        if (r.failed?.length) toast('error', t("Не скачались: {0}", [r.failed.map((f) => f.entry).join(', ')]))
        onModpack?.(r.instance)
      } else {
        loadHave() // вместе с модом могли встать и его зависимости
        if (r.installed?.length > 1) toast('ok', t("Поставлено: {0}", [r.installed.join(', ')]))
        else toast('ok', t("Установлено в {0}", [profileLabel]))
      }
    } else if (r.code === 'MANUAL') setState((s) => ({ ...s, [h.id]: { manual: r.url || h.url } }))
    else {
      setState((s) => ({ ...s, [h.id]: undefined }))
      toast('error', r.error)
    }
  }

  const has = (h) => h.type !== 'modpack' && have.has(`${h.source}:${h.id}`)
  const catName = (id) => catList?.find((c) => c.id === id)?.name || id

  return (
    <div className="catalog">
      <div className="cat-top">
        <div className="tabs">
          {CONTENT_TYPES.map(([id, l]) => (
            <button key={id} className={type === id ? 'on' : ''} onClick={() => setType(id)}>
              {l()}
            </button>
          ))}
        </div>
        <div className="tabs">
          {[
            ['modrinth', 'Modrinth'],
            ['curseforge', 'CurseForge']
          ].map(([id, l]) => (
            <button key={id} className={source === id ? 'on' : ''} onClick={() => setSource(id)}>
              {l}
            </button>
          ))}
        </div>
      </div>

      {prog && (
        <div className="cat-progress">
          <div className="pb-status-text">{prog.text}</div>
          <div className="pb-line">
            <div style={{ width: `${(prog.total ? prog.done / prog.total : 0.05) * 100}%` }} />
          </div>
        </div>
      )}

      {open ? (
        <ProjectPage
          key={open.id}
          hit={open}
          ctx={ctx}
          filters={{ mc: filters.mc || undefined, loader: filters.loader || undefined }}
          installed={has(open)}
          state={state[open.id]}
          blocked={!!blocked}
          onInstall={install}
          onClose={() => setOpen(null)}
        />
      ) : noKey ? (
        <div className="mods-empty">
          <b>{t("CurseForge подключается по API-ключу.")}</b>{' '}{t("Получи бесплатный ключ на console.curseforge.com и впиши его в")}{' '}
          <code>curseforgeApiKey</code>{' '}{t("в brand.config.json — после пересборки вкладка заработает.")}
          <button className="link-btn" onClick={() => api.openLink('https://console.curseforge.com/')}>
            {' '}
            {t("Открыть консоль CurseForge →")}
          </button>
        </div>
      ) : (
        <>
          <div className="cat-filters">
            <div className="mods-search">
              <Search size={16} />
              <input placeholder={t("Поиск на {0}", [source === 'curseforge' ? 'CurseForge' : 'Modrinth'])} value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <select className="input sel" value={filters.mc} onChange={(e) => setFilters((f) => ({ ...f, mc: e.target.value }))} title={t("Версия игры")}>
              <option value="">{t("Любая версия")}</option>
              {[...new Set([ctx.mc, ...releases].filter(Boolean))].map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
            {usesLoader(type) && (
              <select className="input sel" value={filters.loader} onChange={(e) => setFilters((f) => ({ ...f, loader: e.target.value }))} title={t("Загрузчик")}>
                <option value="">{t("Любой загрузчик")}</option>
                {FILTER_LOADERS.map((l) => (
                  <option key={l} value={l}>
                    {LOADER_NAME[l]}
                  </option>
                ))}
              </select>
            )}
            <select className="input sel" value={sort} onChange={(e) => setSort(e.target.value)} title={t("Сортировка")}>
              {SORTS.map(([id, l]) => (
                <option key={id} value={id}>
                  {l()}
                </option>
              ))}
            </select>
            {type !== 'modpack' && (
              <select className="input sel" value={targetKey} onChange={(e) => setTargetKey(e.target.value)} title={t("Куда ставить")}>
                {!insts?.some((i) => i.key === selectedKey) && <option value={selectedKey}>{curLabel}</option>}
                {insts?.map((i) => (
                  <option key={i.key} value={i.key}>
                    {instLabel(i)}
                  </option>
                ))}
              </select>
            )}
            {type === 'datapack' && (
              <select className="input sel" value={world} onChange={(e) => setWorld(e.target.value)} title={t("Куда ставить")}>
                <option value="">{t("В общую папку сборки")}</option>
                {worlds.map((w) => (
                  <option key={w.id} value={w.id}>
                    {t("Мир: {0}", [w.id])}
                  </option>
                ))}
              </select>
            )}
            <button className={`btn ${catsOpen || cats.length ? 'on' : ''}`} onClick={() => setCatsOpen((o) => !o)}>
              {t("Категории")}
              {cats.length ? ` · ${cats.length}` : ''}
            </button>
          </div>
          {catsOpen && (
            <div className="cat-chips">
              {!catList && <span className="muted">{t("Загружаю…")}</span>}
              {catList?.map((c) => (
                <button
                  key={c.id}
                  className={`chip ${cats.includes(c.id) ? 'on' : ''}`}
                  onClick={() => setCats((x) => (x.includes(c.id) ? x.filter((y) => y !== c.id) : [...x, c.id].slice(-10)))}
                >
                  {c.name}
                </button>
              ))}
            </div>
          )}
          {!catsOpen && cats.length > 0 && (
            <div className="cat-chips">
              {cats.map((c) => (
                <button key={c} className="chip on" onClick={() => setCats((x) => x.filter((y) => y !== c))}>
                  {catName(c)} ×
                </button>
              ))}
            </div>
          )}
          <div className="cat-target muted">
            {type === 'modpack'
              ? t("Модпак ставится отдельной сборкой — она появится на вкладке «Версии».")
              : blocked || (inWorld ? t("Ставится в мир «{0}» · {1}", [inWorld, profileLabel]) : t("Ставится в сборку: {0}", [profileLabel]))}
          </div>

          {err && (
            <div className="mods-empty">
              {err.error}{' '}
              <button className="link-btn" onClick={() => (setErr(null), load(res?.hits.length || 0))}>
                {t("Повторить")}
              </button>
            </div>
          )}
          {!res && !err && <div className="spinner" />}
          {res && (
            <>
              <div className="cards">
                {res.hits.map((h) => (
                  <div key={h.id} className="card-mod" onClick={() => setOpen(h)}>
                    <div className="cm-head">
                      <ModIcon src={h.icon} title={h.title} />
                      <div className="mod-body">
                        <div className="mod-title clamp1">{h.title}</div>
                        <div className="mod-author">{h.author && t("от {0}", [h.author])}</div>
                      </div>
                    </div>
                    <div className="mod-sub clamp">{h.description}</div>
                    <div className="cm-tags">
                      {h.categories.slice(0, 3).map((c) => (
                        <span key={c} className="tag">
                          {c}
                        </span>
                      ))}
                    </div>
                    <div className="cm-foot">
                      <span className="mod-dl">
                        ↓ {fmtNum(h.downloads)}
                        {h.updated && <> · {fmtDate(h.updated)}</>}
                      </span>
                      <InstallBtn
                        state={state[h.id]}
                        has={has(h)}
                        disabled={!!blocked}
                        onClick={() => install(h)}
                        label={h.type === 'modpack' ? t("Создать сборку") : null}
                      />
                    </div>
                  </div>
                ))}
              </div>
              {!res.hits.length && <div className="mods-empty">{t("Ничего не нашлось — попробуй убрать фильтры.")}</div>}
              {res.hits.length < res.total && (
                <button className="btn more" disabled={more} onClick={() => load(res.hits.length)}>
                  {more && <span className="spinner sm" />} {t("Показать ещё")}
                </button>
              )}
            </>
          )}
        </>
      )}
    </div>
  )
}
