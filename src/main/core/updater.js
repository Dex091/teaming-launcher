import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import updaterPkg from 'electron-updater'
import { t } from '../../shared/i18n/index.js'

const { autoUpdater } = updaterPkg

/**
 * Откуда брать обновления: GitHub Releases репозитория из brand.config.json → github
 * (можно переопределить через brand.updates, для теста — TEAMING_UPDATE_URL).
 */
function feedOf(brand) {
  if (process.env.TEAMING_UPDATE_URL) return { provider: 'generic', url: process.env.TEAMING_UPDATE_URL }
  const g = brand.github || {}
  const u = brand.updates?.provider ? brand.updates : { provider: 'github', owner: g.owner, repo: g.repo }
  if (u.provider === 'github' && u.owner && u.repo) return { provider: 'github', owner: u.owner, repo: u.repo }
  if (u.provider === 'generic' && u.url) return { provider: 'generic', url: u.url }
  return null
}

/**
 * Тихое автообновление: проверка при старте и раз в 30 минут, загрузка в фоне,
 * установка — по кнопке «Перезапустить» или сама при закрытии лаунчера.
 */
export function initUpdater({ brand, send, canRestart }) {
  const feed = feedOf(brand)
  const state = {
    version: app.getVersion(),
    enabled: !!feed && (app.isPackaged || !!process.env.TEAMING_UPDATE_URL),
    reason: !feed ? t("Репозиторий GitHub не задан (brand.config.json → github)") : !app.isPackaged ? t("В режиме разработки не обновляется") : null,
    status: 'idle', // idle | checking | latest | downloading | ready | error
    next: null,
    percent: 0,
    error: null
  }
  const emit = (patch) => {
    Object.assign(state, patch)
    send('update:state', { ...state })
  }

  if (!state.enabled) return { state: () => ({ ...state }), check: async () => ({ ...state }), install: () => false }

  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.allowDowngrade = false
  autoUpdater.logger = null
  if (!app.isPackaged) {
    // в собранном приложении app-update.yml кладёт сборщик; в dev-тесте создаём его во временной папке
    autoUpdater.forceDevUpdateConfig = true
    const cfg = path.join(app.getPath('temp'), 'teaming-dev-app-update.yml')
    const lines = Object.entries({ ...feed, updaterCacheDirName: 'teaming-launcher-updater' }).map(([k, v]) => `${k}: ${v}`)
    fs.writeFileSync(cfg, lines.join('\n') + '\n')
    autoUpdater.updateConfigPath = cfg
  }
  autoUpdater.setFeedURL(feed)

  autoUpdater.on('checking-for-update', () => state.status !== 'downloading' && state.status !== 'ready' && emit({ status: 'checking', error: null }))
  autoUpdater.on('update-available', (i) => emit({ status: 'downloading', next: i.version, percent: 0 }))
  autoUpdater.on('update-not-available', () => emit({ status: 'latest' }))
  autoUpdater.on('download-progress', (p) => emit({ status: 'downloading', percent: Math.round(p.percent) }))
  autoUpdater.on('update-downloaded', (i) => emit({ status: 'ready', next: i.version, percent: 100 }))
  autoUpdater.on('error', (e) => state.status !== 'ready' && emit({ status: 'error', error: e?.message || String(e) }))

  let checking = false
  const check = async () => {
    if (checking || state.status === 'downloading' || state.status === 'ready') return { ...state }
    checking = true
    try {
      await autoUpdater.checkForUpdates()
    } catch (e) {
      emit({ status: 'error', error: e?.message || String(e) })
    } finally {
      checking = false
    }
    return { ...state }
  }
  setTimeout(check, 4000)
  setInterval(check, 30 * 60 * 1000)

  return {
    state: () => ({ ...state }),
    check,
    install: () => {
      if (state.status !== 'ready' || !canRestart()) return false
      // тихая установка поверх и автоматический перезапуск
      setImmediate(() => autoUpdater.quitAndInstall(true, true))
      return true
    }
  }
}
