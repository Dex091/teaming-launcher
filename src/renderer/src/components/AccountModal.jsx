import { useEffect, useRef, useState } from 'react'
import { t } from '../../../shared/i18n/index.js'

const api = window.teaming

/**
 * Окно «Аккаунт»: вход и регистрация (ник + пароль), а для вошедшего — смена пароля и выход.
 * Пароль нигде не сохраняется: лаунчер сразу превращает ник и пароль в ключ.
 */
export default function AccountModal({ account, onClose, onChange }) {
  const loggedIn = account?.loggedIn
  const [tab, setTab] = useState(account?.wasDevice ? 'register' : 'login')
  const [nick, setNick] = useState(account?.nick || '')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const [changing, setChanging] = useState(false)
  const first = useRef(null)

  useEffect(() => {
    first.current?.focus()
    const k = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [tab, changing])

  const register = tab === 'register' || changing
  const submit = async (e) => {
    e.preventDefault()
    setErr(null)
    if (register && pw !== pw2) return setErr(t("Пароли не совпадают"))
    setBusy(true)
    const r = await api.auth.enter(changing ? account.nick : nick, pw)
    setBusy(false)
    if (!r.ok) return setErr(r.error)
    setPw('')
    setPw2('')
    setChanging(false)
    onChange(r, changing ? t("Пароль изменён") : tab === 'register' ? t("Ник {0} зарегистрирован — заходи на сервер", [r.nick]) : t("Ты вошёл как {0}", [r.nick]))
    if (!changing) onClose()
  }
  const logout = async () => {
    onChange(await api.auth.logout(), t("Ты вышел из аккаунта на этом компьютере"))
  }

  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal acc">
        <button className="modal-x" onClick={onClose} aria-label={t("Закрыть")}>
          ×
        </button>

        {loggedIn && !changing ? (
          <>
            <span className="label">{t("Аккаунт")}</span>
            <h2 className="acc-title">{account.nick}</h2>
            <p className="acc-text">{t("Ты вошёл на этом компьютере. С этим ником и паролем можно зайти с любого компьютера — сервер узнает тебя сам.")}</p>
            <div className="acc-actions">
              <button className="btn" onClick={() => setChanging(true)}>
                {t("Сменить пароль")}
              </button>
              <button className="btn" onClick={logout}>
                {t("Выйти")}
              </button>
            </div>
          </>
        ) : (
          <>
            {!changing && (
              <div className="seg acc-tabs">
                <button className={tab === 'login' ? 'on' : ''} onClick={() => (setTab('login'), setErr(null))}>
                  {t("Вход")}
                </button>
                <button className={tab === 'register' ? 'on' : ''} onClick={() => (setTab('register'), setErr(null))}>
                  {t("Регистрация")}
                </button>
              </div>
            )}
            <h2 className="acc-title">{changing ? t("Новый пароль") : tab === 'login' ? t("С возвращением") : t("Новый аккаунт")}</h2>
            <p className="acc-text">
              {changing
                ? t("Придумай новый пароль. При следующем входе на сервер он заменит старый.")
                : tab === 'login'
                  ? t("Введи ник и пароль, которые ты задал при регистрации.")
                  : account?.wasDevice
                    ? t("Раньше ник был привязан к этому компьютеру. Задай пароль к своему нику — сервер сам перепривяжет его, и ты сможешь заходить с любого компьютера.")
                    : t("Ник — это логин. Придумай пароль: с ним заходишь на сервер с любого компьютера.")}
            </p>
            <form className="acc-form" onSubmit={submit}>
              {!changing && (
                <input ref={first} className="input" placeholder={t("Ник")} value={nick} maxLength={16} spellCheck={false} autoComplete="username" onChange={(e) => setNick(e.target.value.replace(/[^A-Za-z0-9_]/g, ''))} />
              )}
              <input ref={changing ? first : undefined} className="input" type="password" placeholder={register ? t("Пароль (от 8 символов)") : t("Пароль")} value={pw} autoComplete={register ? 'new-password' : 'current-password'} onChange={(e) => setPw(e.target.value)} />
              {register && <input className="input" type="password" placeholder={t("Повтори пароль")} value={pw2} autoComplete="new-password" onChange={(e) => setPw2(e.target.value)} />}
              {err && <div className="acc-err">{err}</div>}
              <button className="play acc-submit" disabled={busy || (!changing && nick.length < 3) || !pw} type="submit">
                {busy ? t("Секунду…") : changing ? t("Сохранить пароль") : tab === 'login' ? t("Войти") : t("Зарегистрироваться")}
              </button>
              {changing && (
                <button className="btn" type="button" onClick={() => setChanging(false)}>
                  {t("Отмена")}
                </button>
              )}
            </form>
            {!changing && <p className="acc-note">{t("Пароль нигде не хранится — ни на сервере, ни у админов. Забудешь — попроси админа отвязать ник.")}</p>}
          </>
        )}
      </div>
    </div>
  )
}
