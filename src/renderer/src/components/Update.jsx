import { useEffect, useState } from 'react'

/** Состояние автообновления лаунчера (общий хук для шапки и настроек). */
export function useUpdate() {
  const [st, setSt] = useState(null)
  useEffect(() => {
    window.teaming.update.state().then(setSt)
    return window.teaming.update.onState(setSt)
  }, [])
  return st
}

/** Значок в шапке: виден, только пока качается обновление или оно готово. */
export function UpdatePill({ busy }) {
  const st = useUpdate()
  if (!st || (st.status !== 'downloading' && st.status !== 'ready')) return null
  if (st.status === 'downloading')
    return (
      <div className="upd-pill" title={`Скачиваю версию ${st.next}`}>
        <span className="upd-ring" style={{ '--p': `${st.percent}%` }} />
        Обновление {st.next} · {st.percent}%
      </div>
    )
  return (
    <button
      className="upd-pill ready"
      disabled={busy}
      title={busy ? 'Сначала закрой игру' : 'Лаунчер закроется на пару секунд и откроется уже обновлённым'}
      onClick={() => window.teaming.update.install()}
    >
      <span className="upd-dot" />
      Перезапустить и обновить до {st.next}
    </button>
  )
}

const TEXT = {
  idle: 'Ещё не проверял',
  checking: 'Проверяю…',
  latest: 'Установлена последняя версия',
  downloading: 'Скачиваю обновление',
  ready: 'Обновление скачано',
  error: 'Не удалось проверить'
}

/** Блок в настройках: версия, статус, кнопки. */
export function UpdateRow({ busy }) {
  const st = useUpdate()
  if (!st) return null
  return (
    <div className="row">
      <div>
        <div className="row-label">Версия лаунчера {st.version}</div>
        <div className="row-hint">
          {!st.enabled
            ? st.reason
            : st.status === 'downloading'
              ? `${TEXT.downloading} ${st.next} · ${st.percent}%`
              : st.status === 'ready'
                ? `${TEXT.ready}: ${st.next}. Поставится при перезапуске`
                : st.status === 'error'
                  ? `${TEXT.error}: ${st.error}`
                  : TEXT[st.status]}
        </div>
      </div>
      {st.enabled &&
        (st.status === 'ready' ? (
          <button className="btn upd-btn" disabled={busy} onClick={() => window.teaming.update.install()}>
            Перезапустить
          </button>
        ) : (
          <button className="btn" disabled={st.status === 'checking' || st.status === 'downloading'} onClick={() => window.teaming.update.check()}>
            Проверить
          </button>
        ))}
    </div>
  )
}
