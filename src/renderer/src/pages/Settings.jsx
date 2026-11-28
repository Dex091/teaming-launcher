import { Folder } from '../icons.jsx'
import { UpdateRow } from '../components/Update.jsx'
import AuthCard from '../components/AuthCard.jsx'

function Toggle({ value, onChange, label, hint }) {
  return (
    <label className="row toggle-row">
      <div>
        <div className="row-label">{label}</div>
        {hint && <div className="row-hint">{hint}</div>}
      </div>
      <button className={`toggle ${value ? 'on' : ''}`} onClick={() => onChange(!value)} type="button">
        <span />
      </button>
    </label>
  )
}

const gb = (mb) => (mb / 1024).toFixed(mb % 1024 ? 1 : 0)

export default function Settings({ settings: s, update, system, busy }) {
  const maxRam = Math.max(2048, Math.floor((system?.totalMb || 8192) * 0.75 / 512) * 512)
  const ramPct = ((s.ramMax - 1024) / (maxRam - 1024)) * 100

  return (
    <div className="settings">
      <div className="page-head">
        <h1><span className="idx">02</span>Настройки</h1>
      </div>

      <div className="settings-grid">
        <AuthCard nick={s.username} />
        <section className="card glass">
          <h3>
            <span className="idx">01</span> Производительность
          </h3>
          <div className="row col">
            <div className="row-split">
              <div className="row-label">Оперативная память</div>
              <div className="ram-value">
                <b>{gb(s.ramMax)}</b> ГБ <span className="muted">из {gb(system?.totalMb || 0)} ГБ</span>
              </div>
            </div>
            <input
              type="range"
              className="slider"
              min={1024}
              max={maxRam}
              step={512}
              value={Math.min(s.ramMax, maxRam)}
              style={{ '--p': `${ramPct}%` }}
              onChange={(e) => update({ ramMax: +e.target.value, ramMin: Math.min(s.ramMin, +e.target.value) })}
            />
            <div className="ram-marks">
              <span>1 ГБ</span>
              <span className="muted">рекомендуем 4–6 ГБ для ванили, 6–8 для модов</span>
              <span>{gb(maxRam)} ГБ</span>
            </div>
          </div>
          <div className="row">
            <div className="row-label">Разрешение окна</div>
            <div className="res">
              <input className="input sm" type="number" value={s.width} onChange={(e) => update({ width: +e.target.value || 854 })} />
              <span className="muted">×</span>
              <input className="input sm" type="number" value={s.height} onChange={(e) => update({ height: +e.target.value || 480 })} />
            </div>
          </div>
          <Toggle label="Полноэкранный режим" value={s.fullscreen} onChange={(v) => update({ fullscreen: v })} />
        </section>

        <section className="card glass">
          <h3><span className="idx">02</span> Лаунчер</h3>
          <UpdateRow busy={busy} />
          <Toggle
            label="Прятать лаунчер во время игры"
            hint="Вернётся сам, когда закроешь Minecraft"
            value={s.hideOnLaunch}
            onChange={(v) => update({ hideOnLaunch: v })}
          />
          <Toggle
            label="Голова скина по нику"
            hint="Берётся с mc-heads.net — сайт видит твой ник. Свой скин из редактора работает и без этого"
            value={s.onlineHeads !== false}
            onChange={(v) => update({ onlineHeads: v })}
          />
          <Toggle label="Показывать снапшоты" value={s.showSnapshots} onChange={(v) => update({ showSnapshots: v })} />
          <Toggle label="Показывать альфы и беты" hint="Самые первые версии игры" value={s.showOld} onChange={(v) => update({ showOld: v })} />
          <div className="row">
            <div>
              <div className="row-label">Папка игры</div>
              <div className="row-hint mono">{system?.gameDir}</div>
            </div>
            <button className="btn" onClick={() => window.teaming.openFolder('')}>
              <Folder size={16} /> Открыть
            </button>
          </div>
          <div className="quick-folders">
            {['saves', 'resourcepacks', 'shaderpacks', 'screenshots', 'logs'].map((f) => (
              <button key={f} className="chip" onClick={() => window.teaming.openFolder(f)}>
                {f}
              </button>
            ))}
          </div>
        </section>

        <section className="card glass wide">
          <h3><span className="idx">03</span> Java</h3>
          <div className="row col">
            <div className="row-label">Путь к Java</div>
            <div className="row-hint">Оставь пустым — лаунчер сам скачает официальную Java нужной версии для каждой версии игры.</div>
            <input
              className="input mono"
              placeholder="авто"
              value={s.javaPath}
              onChange={(e) => update({ javaPath: e.target.value })}
            />
          </div>
          <div className="row col">
            <div className="row-label">Дополнительные аргументы JVM</div>
            <input
              className="input mono"
              placeholder="-XX:+UseG1GC"
              value={s.jvmArgs}
              onChange={(e) => update({ jvmArgs: e.target.value })}
            />
          </div>
        </section>
      </div>
    </div>
  )
}
