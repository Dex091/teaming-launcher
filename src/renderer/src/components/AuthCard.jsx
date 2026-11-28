import { useEffect, useState } from 'react'

const api = window.teaming

/**
 * «Вход на сервер»: пароль к нику. Ник — логин, пароль — пароль; с ними можно зайти с любого компьютера.
 * Пароль не сохраняется: лаунчер сразу превращает его в ключ.
 */
export default function AuthCard({ nick }) {
  const [st, setSt] = useState(null)
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)

  const refresh = () => api.auth.status().then(setSt)
  useEffect(() => {
    refresh()
  }, [nick])

  const nickOk = /^[A-Za-z0-9_]{3,16}$/.test(nick || '')
  const isPassword = st?.mode === 'password'
  const needPassword = isPassword && st.needPassword
  const showForm = !isPassword || needPassword || editing
  // при повторном вводе (вышел / другой компьютер) подтверждение не нужно — пароль уже придуман
  const confirm = !isPassword || editing

  const submit = async (e) => {
    e.preventDefault()
    setMsg(null)
    if (confirm && pw !== pw2) return setMsg({ kind: 'error', text: 'Пароли не совпадают' })
    setBusy(true)
    const r = await api.auth.setPassword(pw)
    setBusy(false)
    if (!r.ok) return setMsg({ kind: 'error', text: r.error })
    setPw('')
    setPw2('')
    setEditing(false)
    setSt(r)
    setMsg({ kind: 'ok', text: 'Готово. При следующем входе на сервер ник привяжется к паролю.' })
  }

  const out = async () => {
    setSt(await api.auth.logout())
    setMsg({ kind: 'ok', text: 'Вышел на этом компьютере. Чтобы зайти на сервер, введи пароль снова.' })
  }

  return (
    <section className="card glass auth-card">
      <h3>
        <span className="idx">00</span> Вход на сервер
      </h3>

      <div className="auth-state">
        <span className={`auth-dot ${isPassword && !needPassword ? 'ok' : needPassword ? 'warn' : ''}`} />
        <div>
          <div className="row-label">
            {!st ? '…' : needPassword ? `Для ника ${st.nick || nick} нужен пароль` : isPassword ? `Вход по паролю — ${st.nick}` : 'Ник привязан к этому компьютеру'}
          </div>
          <div className="row-hint">
            {needPassword
              ? 'Введи пароль от ника — и можно играть на сервере.'
              : isPassword
                ? 'Ник — логин, пароль — пароль. С ними заходишь с любого компьютера. Пароль нигде не хранится.'
                : 'С другого компьютера под этим ником не зайти. Задай пароль — и заходи откуда угодно.'}
          </div>
        </div>
      </div>

      {showForm && (
        <form className="auth-form" onSubmit={submit}>
          <input className="input" type="text" value={nick || ''} readOnly title="Ник меняется слева внизу" autoComplete="username" />
          <input className="input" type="password" placeholder={needPassword ? 'Пароль' : 'Новый пароль (от 8 символов)'} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete={confirm ? 'new-password' : 'current-password'} />
          {confirm && <input className="input" type="password" placeholder="Повтори пароль" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" />}
          <div className="auth-actions">
            <button className="btn primary" disabled={busy || !nickOk || !pw} type="submit">
              {busy ? 'Секунду…' : needPassword ? 'Войти' : editing ? 'Сменить пароль' : 'Включить вход по паролю'}
            </button>
            {editing && (
              <button className="btn" type="button" onClick={() => setEditing(false)}>
                Отмена
              </button>
            )}
          </div>
          {!nickOk && <div className="row-hint">Сначала введи ник слева внизу.</div>}
        </form>
      )}

      {isPassword && !needPassword && !editing && (
        <div className="auth-actions">
          <button className="btn" onClick={() => setEditing(true)}>
            Сменить пароль
          </button>
          <button className="btn" onClick={out}>
            Выйти на этом компьютере
          </button>
        </div>
      )}

      {msg && <div className={`auth-msg ${msg.kind}`}>{msg.text}</div>}
    </section>
  )
}
