import fsp from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'

const totalMb = Math.floor(os.totalmem() / 1024 / 1024)

export const DEFAULTS = {
  username: '', // ник игрок вводит сам при первом запуске
  version: null,
  ramMax: Math.min(4096, Math.max(2048, Math.floor(totalMb / 4 / 512) * 512)),
  ramMin: 1024,
  width: 1280,
  height: 720,
  fullscreen: false,
  javaPath: '',
  jvmArgs: '',
  hideOnLaunch: true,
  showSnapshots: false,
  showOld: false,
  loader: 'vanilla',
  onlineHeads: true // голова скина по нику с mc-heads.net (ник уходит на этот сайт)
}

const file = (dirs) => path.join(dirs.root, 'launcher_settings.json')

export async function loadSettings(dirs) {
  try {
    return { ...DEFAULTS, ...JSON.parse(await fsp.readFile(file(dirs), 'utf8')) }
  } catch {
    return { ...DEFAULTS }
  }
}

export async function saveSettings(dirs, s) {
  await fsp.mkdir(dirs.root, { recursive: true })
  const clean = { ...DEFAULTS, ...s }
  await fsp.writeFile(file(dirs), JSON.stringify(clean, null, 2))
  return clean
}

export { totalMb }
