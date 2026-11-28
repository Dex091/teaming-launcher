import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'

export function getDirs() {
  const appData = app.getPath('appData')
  const root = path.join(appData, '.teaming')
  // Одноразовый перенос данных из старого названия лаунчера
  const legacy = path.join(appData, '.nova')
  if (!fs.existsSync(root) && fs.existsSync(legacy)) {
    try {
      fs.renameSync(legacy, root)
      const oldSettings = path.join(root, 'nova_settings.json')
      if (fs.existsSync(oldSettings)) fs.renameSync(oldSettings, path.join(root, 'launcher_settings.json'))
    } catch {}
  }
  return {
    root,
    game: root,
    versions: path.join(root, 'versions'),
    libraries: path.join(root, 'libraries'),
    assets: path.join(root, 'assets'),
    runtime: path.join(root, 'runtime')
  }
}
