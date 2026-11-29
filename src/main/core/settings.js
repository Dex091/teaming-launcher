import fsp from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'

const totalMb = Math.floor(os.totalmem() / 1024 / 1024)

export const DEFAULTS = {
  username: '', // ник игрок вводит сам при первом запуске
  version: null,
  // сборке с 200 модами и шейдерами 4 ГБ мало: при 16 ГБ и больше — 6 ГБ
  ramMax: totalMb >= 15000 ? 6144 : Math.min(4096, Math.max(2048, Math.floor(totalMb / 4 / 512) * 512)),
  ramMin: 1024,
  width: 1280,
  height: 720,
  fullscreen: false,
  javaPath: '',
  jvmArgs: '',
  hideOnLaunch: true,
  showSnapshots: false,
  showOld: false,
  loader: 'pack', // при первом запуске выбрана наша сборка с модами
  onlineHeads: true, // голова скина по нику с mc-heads.net (ник уходит на этот сайт)
  theme: 'newyear' // оформление: newyear | classic
}

const file = (dirs) => path.join(dirs.root, 'launcher_settings.json')

export async function loadSettings(dirs) {
  let saved
  try {
    saved = JSON.parse(await fsp.readFile(file(dirs), 'utf8'))
  } catch {
    return { ...DEFAULTS }
  }
  const s = { ...DEFAULTS, ...saved }
  // один раз переключаем уже установленные лаунчеры на нашу сборку — дальше игрок выбирает сам
  // и один раз поднимаем память с прежних 4 ГБ по умолчанию (своё значение игрока не трогаем)
  if (!saved.packDefault || !saved.ramBumped) {
    if (!saved.packDefault) s.loader = 'pack'
    if (!saved.ramBumped && saved.ramMax === 4096) s.ramMax = DEFAULTS.ramMax
    s.packDefault = s.ramBumped = true
    await fsp.writeFile(file(dirs), JSON.stringify(s, null, 2)).catch(() => {})
  }
  return s
}

export async function saveSettings(dirs, s) {
  await fsp.mkdir(dirs.root, { recursive: true })
  const clean = { ...DEFAULTS, packDefault: true, ramBumped: true, ...s }
  await fsp.writeFile(file(dirs), JSON.stringify(clean, null, 2))
  return clean
}

export { totalMb }
