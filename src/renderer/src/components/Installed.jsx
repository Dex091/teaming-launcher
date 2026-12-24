import { useEffect, useRef, useState } from 'react'
import { Search, X, Refresh, Folder } from '../icons.jsx'
import { ModIcon, CONTENT_TYPES } from './Catalog.jsx'
import { t } from '../../../shared/i18n/index.js'

const api = window.teaming
const TYPES = CONTENT_TYPES.filter(([id]) => id !== 'modpack')
const DIR = { mod: 'mods', resourcepack: 'resourcepacks', shader: 'shaderpacks', datapack: 'datapacks' }
const SOURCE = { local: () => t("добавлен вручную"), curseforge: () => 'CurseForge', modrinth: () => 'Modrinth', github: () => t("наш модпак") }

/** Установленное в выбранной сборке: моды, ресурспаки, шейдеры, датапаки. */
export default function Installed({ profile, ctx, toast, only, world }) {
  const tabs = only ? TYPES.filter(([id]) => id === only) : TYPES
  const [type, setType] = useState(only || 'mod')
  const [lists, setLists] = useState({})
  const [filter, setFilter] = useState('')
  const [updates, setUpdates] = useState(null) // null — не проверяли
  const [checking, setChecking] = useState(false)
  const [busy, setBusy] = useState({})
  const key = JSON.stringify(profile)
  const locked = (m) => ctx.pack && type === 'mod' // моды нашего пака — только смотреть

  // ответ про прежнюю сборку мог прийти уже после переключения — его не показываем
  const where = key + (world || '')
  const whereNow = useRef(where)
  whereNow.current = where
  const reload = (ty = type) =>
    api.mods.list({ profile, type: ty, world }).then((r) => whereNow.current === where && setLists((l) => ({ ...l, [ty]: r.ok ? r.mods : [] })))
  useEffect(() => {
    setLists({})
    setUpdates(null)
    tabs.forEach(([ty]) => reload(ty))
  }, [key, world])
  useEffect(() => setUpdates(null), [type])

  const mods = lists[type]
  const shown = (mods || []).filter((m) => !filter || m.title.toLowerCase().includes(filter.toLowerCase()))

  const check = async () => {
    setChecking(true)
    const r = await api.mods.updates({ profile, type, world })
    setChecking(false)
    if (whereNow.current !== where) return
    if (!r.ok) return toast('error', r.error)
    setUpdates(r.updates)
    reload() // проверка заодно опознаёт файлы, положенные вручную
    if (!Object.keys(r.updates).length) toast('ok', t("Всё свежее"))
  }
  const update = async (m) => {
    const u = updates?.[m.file]
    if (!u || !m.key) return
    setBusy((b) => ({ ...b, [m.file]: true }))
    const [source, id] = m.key.split(':')
    const r = await api.mods.install({ source, id, version: u.versionId, type, profile, world })
    setBusy((b) => ({ ...b, [m.file]: false }))
    if (!r.ok) return toast('error', r.error), false
    setUpdates((x) => {
      const n = { ...x }
      delete n[m.file]
      return n
    })
    return true
  }
  const updateAll = async () => {
    const list = (mods || []).filter((m) => updates?.[m.file])
    let ok = 0
    for (const m of list) if (await update(m)) ok++
    reload()
    if (ok) toast('ok', t("Обновлено: {0}", [ok]))
  }
  const act = async (fn) => {
    const r = await fn()
    if (!r.ok) toast('error', r.error)
    reload()
  }

  const nUpd = updates ? Object.keys(updates).length : 0
  return (
    <div className="installed">
      <div className="cat-top">
        <div className="tabs" hidden={!!only}>
          {tabs.map(([id, l]) => (
            <button key={id} className={type === id ? 'on' : ''} onClick={() => setType(id)}>
              {l()}
              {lists[id]?.length ? ` · ${lists[id].length}` : ''}
            </button>
          ))}
        </div>
        <div className="inst-actions">
          {!locked() && (
            <button className="btn" onClick={check} disabled={checking || !mods?.length}>
              {checking ? <span className="spinner sm" /> : <Refresh size={14} />} {t("Проверить обновления")}
            </button>
          )}
          {nUpd > 0 && (
            <button className="btn install" onClick={updateAll}>
              {t("Обновить всё · {0}", [nUpd])}
            </button>
          )}
          <button className="btn" onClick={() => api.openInstance(profile, world ? `saves/${world}/datapacks` : DIR[type])}>
            <Folder size={14} />{' '}{t("Папка")}
          </button>
        </div>
      </div>

      {mods?.length > 8 && (
        <div className="mods-search">
          <Search size={16} />
          <input placeholder={t("Найти среди установленного")} value={filter} onChange={(e) => setFilter(e.target.value)} />
        </div>
      )}
      {type === 'datapack' && !world && <div className="cat-target muted">{t("Это общая папка датапаков сборки. В конкретный мир их ставят на вкладке «Версии» → «Миры» или выбрав мир при установке из каталога.")}</div>}
      {locked() && <div className="cat-target muted">{t("Моды нашего модпака обновляет лаунчер — менять их нельзя, иначе сервер не пустит.")}</div>}

      {!mods ? (
        <div className="spinner" />
      ) : !mods.length ? (
        <div className="mods-empty">{world ? t("В этом мире датапаков нет — поставь их из каталога, выбрав этот мир.") : t("Здесь пока пусто — найди что-нибудь в каталоге.")}</div>
      ) : (
        <div className="mod-list">
          {shown.map((m) => {
            const u = updates?.[m.file]
            return (
              <div key={m.file} className={`mod-row ${m.enabled ? '' : 'off'}`}>
                <ModIcon src={m.icon} title={m.title} />
                <div className="mod-body">
                  <div className="mod-title">
                    {m.title}
                    {m.managed === 'pack' && <span className="tag accent">{t("из пака")}</span>}
                    {m.dependency && <span className="tag">{t("зависимость")}</span>}
                  </div>
                  <div className="mod-sub">
                    {m.version || m.file} · {(SOURCE[m.source] || SOURCE.local)()}
                  </div>
                </div>
                {u && !locked() && (
                  <button className="btn install" disabled={busy[m.file]} onClick={() => update(m).then(() => reload())} title={t("Обновить")}>
                    {busy[m.file] ? <span className="spinner sm" /> : '↑'} {u.version}
                  </button>
                )}
                {!locked() && (
                  <>
                    <button
                      className={`toggle ${m.enabled ? 'on' : ''}`}
                      title={m.enabled ? t("Выключить") : t("Включить")}
                      onClick={() => act(() => api.mods.toggle({ profile, type, world, file: m.file, enabled: !m.enabled }))}
                    >
                      <span />
                    </button>
                    <button className="icon-btn" title={t("Удалить")} onClick={() => act(() => api.mods.remove({ profile, type, world, file: m.file }))}>
                      <X size={15} />
                    </button>
                  </>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
