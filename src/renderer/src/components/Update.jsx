import { useEffect, useState } from 'react'
import { t } from '../../../shared/i18n/index.js'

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
      <div className="upd-pill" title={t("Скачиваю версию {0}", [st.next])}>
        <span className="upd-ring" style={{ '--p': `${st.percent}%` }} />
        {t("Обновление")}{' '}{st.next} · {st.percent}%
      </div>
    )
  return (
    <button
      className="upd-pill ready"
      disabled={busy}
      title={busy ? t("Сначала закрой игру") : t("Лаунчер закроется на пару секунд и откроется уже обновлённым")}
      onClick={() => window.teaming.update.install()}
    >
      <span className="upd-dot" />
      {t("Перезапустить и обновить до")}{' '}{st.next}
    </button>
  )
}

const TEXT = {
  idle: t("Ещё не проверял"),
  checking: t("Проверяю…"),
  latest: t("Установлена последняя версия"),
  downloading: t("Скачиваю обновление"),
  ready: t("Обновление скачано"),
  error: t("Не удалось проверить")
}

/** Блок в настройках: версия, статус, кнопки. */
export function UpdateRow({ busy }) {
  const st = useUpdate()
  if (!st) return null
  return (
    <div className="row">
      <div>
        <div className="row-label">{t("Версия лаунчера")}{' '}{st.version}</div>
        <div className="row-hint">
          {!st.enabled
            ? st.reason
            : st.status === 'downloading'
              ? `${TEXT.downloading} ${st.next} · ${st.percent}%`
              : st.status === 'ready'
                ? t("{0}: {1}. Поставится при перезапуске", [TEXT.ready, st.next])
                : st.status === 'error'
                  ? `${TEXT.error}: ${st.error}`
                  : TEXT[st.status]}
        </div>
      </div>
      {st.enabled &&
        (st.status === 'ready' ? (
          <button className="btn upd-btn" disabled={busy} onClick={() => window.teaming.update.install()}>
            {t("Перезапустить")}
          </button>
        ) : (
          <button className="btn" disabled={st.status === 'checking' || st.status === 'downloading'} onClick={() => window.teaming.update.check()}>
            {t("Проверить")}
          </button>
        ))}
    </div>
  )
}
