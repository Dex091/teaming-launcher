import { t } from '../../../shared/i18n/index.js'
/** Вспышка Klein blue с сеткой при старте игры (референс 7). */
export default function LaunchFlash({ version, username }) {
  return (
    <div className="flash">
      <div className="flash-grid" />
      <div className="flash-corner tl">Teaming</div>
      <div className="flash-corner tr">{version}</div>
      <div className="flash-corner bl">{username}</div>
      <div className="flash-corner br">ok</div>
      <div className="flash-text">{t("Увидимся в игре")}</div>
    </div>
  )
}
