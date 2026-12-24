import { app, BrowserWindow, ipcMain, shell, clipboard } from 'electron'
import { execFile } from 'node:child_process'
import path from 'node:path'
import fsp from 'node:fs/promises'
import brand from '../../brand.config.json'
import { getDirs } from './core/paths.js'
import { listVersions } from './core/versions.js'
import { launchGame } from './core/launch.js'
import { pingServer } from './core/serverPing.js'
import { loadSettings, saveSettings, totalMb } from './core/settings.js'
import { loaderSupport, prepareProfile, instanceDir } from './core/loaders.js'
import { searchMods, installMod, listContent, removeContent, toggleContent, getCategories, getProject, getVersions, checkUpdates } from './core/mods.js'
import { instancesMeta, instanceKey, validKey, applyOverrides, addPlaytime, listInstances, createInstance, deleteInstance, patchInstance, importModpack, listWorlds, OVERRIDABLE } from './core/instances.js'
import { packStatus, installPack, packProfile, loadPack, cachedPack, dropOldPackDir } from './core/modpack.js'
import { initUpdater } from './core/updater.js'
import { identityFiles, ensureIdentity } from './core/identity.js'
import { ensureServerEntry } from './core/servers.js'
import { findCrash } from './core/crash.js'
import { setPresence } from './core/discord.js'

const openedAt = Date.now()
const idlePresence = () => setPresence({ details: t("В лаунчере"), timestamps: { start: openedAt } })
import { t, setLang, detectLang } from '../shared/i18n/index.js'

// второй запуск не открывает второй лаунчер, а показывает уже открытый (он мог спрятаться на время игры)
if (app.isPackaged && !app.requestSingleInstanceLock()) app.exit(0)
app.on('second-instance', () => {
  if (!win || win.isDestroyed()) return
  quitAfterGame = false
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
})

let win = null
let game = null
let launching = false // игра готовится: файлы качаются, процесса ещё нет
let closing = false // игру уже попросили закрыться
let quitAfterGame = false // окно закрыли во время игры — выйдем вместе с ней
let quitting = false
app.on('before-quit', () => (quitting = true))
let packBusy = false
const dirs = getDirs()
let pack = null
// описание модпака: из GitHub (или старый список в brand.config.json); обновляем перед установкой/запуском
let packLoading = null
const refreshPack = () =>
  (packLoading ||= loadPack(dirs, brand)
    .then((p) => (pack = p || pack))
    .finally(() => (packLoading = null)))
const packReady = refreshPack()
packReady.then((p) => dropOldPackDir(dirs, p)).catch(() => {})
// ключ CurseForge вшивается при сборке из secrets.json (см. electron.vite.config.mjs)
const cfKey = __CF_KEY__ || brand.curseforgeApiKey || ''
let updater = null

function createWindow() {
  win = new BrowserWindow({
    width: 1240,
    height: 760,
    minWidth: 1040,
    minHeight: 660,
    frame: false,
    show: false,
    backgroundColor: '#000000',
    title: `${brand.name} Launcher`,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  win.once('ready-to-show', () => win.show())
  // Интерфейс нарисован под окно ~1280×780. В большом окне (и во весь экран) масштабируем его целиком,
  // чтобы он не тонул в пустоте: пропорции и раскладка остаются как задуманы.
  const fitZoom = () => {
    if (win.isDestroyed()) return
    const [w, h] = win.getContentSize()
    const z = Math.min(2, Math.max(1, Math.min(w / 1280, h / 780)))
    if (Math.abs(win.webContents.getZoomFactor() - z) > 0.01) win.webContents.setZoomFactor(z)
  }
  win.on('resize', fitZoom)
  win.webContents.on('did-finish-load', fitZoom)
  win.on('maximize', () => send('win:state', { maximized: true }))
  win.on('unmaximize', () => send('win:state', { maximized: false }))
  // пока идёт игра, окно только прячем: лаунчеру ещё считать время игры и объяснять вылет
  win.on('close', (e) => {
    if (!game || quitting) return
    e.preventDefault()
    quitAfterGame = true
    win.hide()
  })
  // окно лаунчера никуда не уходит: ни по чужой ссылке, ни из-за файла, брошенного мимо
  win.webContents.on('will-navigate', (e) => e.url !== win.webContents.getURL() && e.preventDefault())
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })

  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(path.join(__dirname, '../renderer/index.html'))
  if (process.env.TEAMING_SNAP) win.webContents.once('did-finish-load', () => snapshots(process.env.TEAMING_SNAP))
  if (process.env.TEAMING_TEST_LAUNCH) win.webContents.once('did-finish-load', testLaunch)
  if (process.env.TEAMING_WINTER_TEST) win.webContents.once('did-finish-load', () => winterTest(process.env.TEAMING_WINTER_TEST))
  if (process.env.TEAMING_PAINT_TEST) win.webContents.once('did-finish-load', () => paintTest(process.env.TEAMING_PAINT_TEST))
  if (process.env.TEAMING_PERF) win.webContents.once('did-finish-load', perfTest)
  if (process.env.TEAMING_FADE) win.webContents.once('did-finish-load', fadeTest)
}

/** Отладка: TEAMING_FADE=<папка> — одно облако и 30 кадров его затухания. */
async function fadeTest() {
  const dir = process.env.TEAMING_FADE
  await fsp.mkdir(dir, { recursive: true })
  await new Promise((r) => setTimeout(r, 4000))
  await win.webContents.executeJavaScript('window.__debug.one()')
  for (let i = 0; i < 30; i++) {
    const img = await win.webContents.capturePage({ x: 560, y: 160, width: 400, height: 360 })
    await fsp.writeFile(path.join(dir, String(i).padStart(2, '0') + '.png'), img.toPNG())
    await new Promise((r) => setTimeout(r, 100))
  }
  app.exit(0)
}

/** Отладка: TEAMING_PERF=<файл> — 6 секунд быстро «водит мышью» и пишет FPS фона. */
async function perfTest() {
  // нагрузка на процессор по процессам (окно, видео, главный) в разных оформлениях и вкладках, плюс свёрнутое окно
  const out = process.env.TEAMING_PERF
  const pause = (ms) => new Promise((r) => setTimeout(r, ms))
  const js = (code) => win.webContents.executeJavaScript(code).catch((e) => String(e))
  const cpu = async (ms = 4000) => {
    app.getAppMetrics()
    const fps0 = await js('window.__debug?.frames || 0')
    await pause(ms)
    const m = app.getAppMetrics()
    const by = {}
    for (const p of m) by[p.type] = +((by[p.type] || 0) + p.cpu.percentCPUUsage).toFixed(1)
    by.total = +m.reduce((a, p) => a + p.cpu.percentCPUUsage, 0).toFixed(1)
    by.fx = JSON.parse(await js('JSON.stringify(Object.fromEntries(Object.entries(window.__debug?.fx || {}).map(([k, v]) => [k, v.fps + " к/с, " + v.msPerSec + " мс/с"])))'))
    return by
  }
  await pause(6000)
  const res = {}
  for (const theme of (process.env.TEAMING_PERF_THEMES || 'newyear,gold,classic').split(',')) {
    await js(`window.__debug.setTheme(${JSON.stringify(theme)})`)
    for (const page of ['Главная', 'Скин', 'Настройки']) {
      await js(`document.querySelector('.nav[title="${t(page)}"]')?.click()`)
      await pause(1500)
      res[`${theme} / ${page}`] = await cpu()
    }
  }
  await js(`document.querySelector('.nav[title="${t('Главная')}"]')?.click()`)
  win.minimize()
  await pause(1500)
  res['свёрнуто'] = await cpu()
  win.restore()
  await fsp.writeFile(out, JSON.stringify(res, null, 1))
  app.exit(0)
}

/** Отладка: TEAMING_TEST_LAUNCH=<версия>[:fabric|:forge], "pack" или "inst:<ключ сборки>" — запускает игру и выходит. */
async function testLaunch() {
  const spec = process.env.TEAMING_TEST_LAUNCH
  const out = process.env.TEAMING_TEST_OUT
  const [mc, loader] = spec.split(':')
  const profile = spec === 'pack' ? { pack: true } : mc === 'inst' ? { inst: loader } : { mc, loader: loader || 'vanilla' }
  // TEAMING_TEST_SERVER=host:port — сразу зайти на сервер и подождать, пустит ли
  const [tsHost, tsPort] = (process.env.TEAMING_TEST_SERVER || '').split(':')
  const testServer = tsHost ? { address: tsHost, port: Number(tsPort) || 25565 } : null
  const log = []
  const origSend = win.webContents.send.bind(win.webContents)
  win.webContents.send = (ch, data) => {
    if (ch === 'game:log') log.push(data)
    if (ch === 'game:progress') log.push(`[progress] ${data.text}\n`)
    return origSend(ch, data)
  }
  await new Promise((r) => setTimeout(r, 2000))
  const t0 = Date.now()
  const res = await win.webContents.executeJavaScript(`window.teaming.game.launch(${JSON.stringify(profile)}, ${JSON.stringify(testServer)})`)
  log.push(`[test] launch result ${JSON.stringify(res)} after ${Date.now() - t0}ms\n`)
  const ready = /Sound engine started|OpenAL initialized|Created: \d+x\d+/
  const deadline = Date.now() + 240000
  while (game && Date.now() < deadline && !ready.test(log.join(''))) await new Promise((r) => setTimeout(r, 1000))
  log.push(`[test] game alive: ${!!game}, ready marker: ${ready.test(log.join(''))}\n`)
  if (testServer) for (let i = 0; i < 40 && game && !/Connecting to|Disconnected|disconnect/i.test(log.join('')); i++) await new Promise((r) => setTimeout(r, 1000))
  if (testServer && game) await new Promise((r) => setTimeout(r, 15000))
  if (out) await fsp.writeFile(out + '.png', (await win.webContents.capturePage()).toPNG())
  // закрываем так же, как кнопка «Закрыть игру»: мягко, и ждём, пока процесс выйдет сам
  const t1 = Date.now()
  const how = await win.webContents.executeJavaScript('window.teaming.game.kill()')
  while (game && Date.now() - t1 < 40000) await new Promise((r) => setTimeout(r, 250))
  log.push(`[test] close: ${how}, exited: ${!game}, ${Date.now() - t1}ms\n`)
  game?.kill()
  await new Promise((r) => setTimeout(r, 1500))
  if (out) await fsp.writeFile(out + '.log', log.join(''))
  app.exit(0)
}

/**
 * Отладка: TEAMING_WINTER_TEST=<папка> — кадры новогодней сцены в заданные моменты.
 * TEAMING_WINTER_SHOTS="bottom:rabbit:0.5,1.2,3 sky:sleigh:2,5" — какие сценки и секунды снять.
 */
async function winterTest(dir) {
  const pause = (ms) => new Promise((r) => setTimeout(r, ms))
  const js = (code) => win.webContents.executeJavaScript(code).catch((e) => String(e))
  await fsp.mkdir(dir, { recursive: true })
  await pause(5000)
  const log = []
  for (const spec of (process.env.TEAMING_WINTER_SHOTS || 'bottom:rabbit:0.3,1,2.2,3.4,4.4,5.8,6.4').split(' ')) {
    const [kind, name, times] = spec.split(':')
    for (const tt of times.split(',')) {
      const r = await js(`window.__debug.winter.seek(${JSON.stringify(kind)}, ${JSON.stringify(name)}, ${tt})`)
      await pause(150)
      const img = (await win.webContents.capturePage()).crop({ x: 0, y: 0, width: 1280, height: 760 })
      await fsp.writeFile(path.join(dir, `${name}-${tt}.png`), img.toPNG())
      log.push(`${name} ${tt}: actors ${r}`)
    }
  }
  await fsp.writeFile(path.join(dir, 'winter.txt'), log.join('\n'))
  app.quit()
}

/**
 * Отладка: TEAMING_PAINT_TEST=<папка> — настоящей мышью рисует по 3D-модели скина в нескольких точках
 * и снимает экран: голубые кольца — где была мышь, мазки должны оказаться ровно под ними.
 */
async function paintTest(dir) {
  const pause = (ms) => new Promise((r) => setTimeout(r, ms))
  const js = (code) => win.webContents.executeJavaScript(code).catch((e) => String(e))
  await fsp.mkdir(dir, { recursive: true })
  if (process.env.TEAMING_SNAP_MAX) win.maximize()
  await pause(5000)
  await js(`document.querySelector('.nav[title="${t('Скин')}"]')?.click()`)
  await pause(2500)
  await js(`window.__debug.skinView(-0.35, 0.05, 74)`)
  await pause(300)
  const z = win.webContents.getZoomFactor()
  const r = JSON.parse(await js(`JSON.stringify((() => { const b = document.querySelector('.skin3d canvas').getBoundingClientRect(); return [b.left, b.top, b.width, b.height] })())`))
  const pts = (process.env.TEAMING_PAINT_PTS || '0.5,0.36 0.5,0.22 0.42,0.3 0.56,0.48 0.47,0.62 0.6,0.3').split(' ').map((q) => q.split(',').map(Number))
  const log = [`zoom ${z} canvas ${r.join(',')} dpr ${await js('window.devicePixelRatio')}`]
  for (const [fx, fy] of pts) {
    const x = r[0] + r[2] * fx
    const y = r[1] + r[3] * fy
    const X = Math.round(x * z)
    const Y = Math.round(y * z)
    win.webContents.sendInputEvent({ type: 'mouseMove', x: X, y: Y })
    await pause(120)
    log.push(`${fx},${fy} → hit ${await js(`JSON.stringify(window.__debug.lastHit || null)`)}`)
    win.webContents.sendInputEvent({ type: 'mouseDown', x: X, y: Y, button: 'left', clickCount: 1 })
    await pause(60)
    win.webContents.sendInputEvent({ type: 'mouseUp', x: X, y: Y, button: 'left', clickCount: 1 })
    await pause(120)
    await js(`(() => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:${x - 7}px;top:${y - 7}px;width:14px;height:14px;border:2px solid #00e5ff;border-radius:50%;pointer-events:none;z-index:99999'; document.body.appendChild(d) })()`)
  }
  win.webContents.sendInputEvent({ type: 'mouseMove', x: 5, y: 5 })
  await pause(600)
  await fsp.writeFile(path.join(dir, 'paint.png'), (await win.webContents.capturePage()).toPNG())
  const shot = async (name) => fsp.writeFile(path.join(dir, name + '.png'), (await win.webContents.capturePage()).toPNG())
  // плащ: HD-картинка 512×256 с мелкими деталями и обычная картинка (не 2:1) — вписывается в лицевую сторону
  const hd = `(() => { const c = document.createElement('canvas'); c.width = 512; c.height = 256; const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, '#2a1b6b'); g.addColorStop(1, '#ff4da0'); x.fillStyle = g; x.fillRect(0, 0, 512, 256);
    x.fillStyle = '#fff'; x.font = 'bold 22px sans-serif'; x.fillText('HD', 30, 60); x.fillText('TEAMING', 12, 110);
    x.strokeStyle = '#ffd23c'; x.lineWidth = 3; x.beginPath(); x.arc(48, 150, 28, 0, 7); x.stroke(); return c.toDataURL() })()`
  log.push('hd: ' + (await js(`window.__debug.capeLoad(${hd})`)))
  await js(`document.querySelector('.skin-flat.cape')?.scrollIntoView({ block: 'center' })`)
  await js(`window.__debug.skinView(Math.PI - 0.35, 0.1, 60)`)
  await pause(800)
  log.push('hd png: ' + JSON.stringify(await js(`window.__debug.capePngInfo()`)))
  await shot('cape-hd')
  const pic = `(() => { const c = document.createElement('canvas'); c.width = 300; c.height = 420; const x = c.getContext('2d');
    const g = x.createRadialGradient(150, 160, 10, 150, 200, 260); g.addColorStop(0, '#ffe08a'); g.addColorStop(1, '#1d6f8a'); x.fillStyle = g; x.fillRect(0, 0, 300, 420);
    x.fillStyle = '#c0392b'; x.beginPath(); x.arc(150, 170, 70, 0, 7); x.fill(); x.fillStyle = '#fff'; x.font = 'bold 40px sans-serif'; x.fillText('PHOTO', 82, 330); return c.toDataURL() })()`
  log.push('pic: ' + (await js(`window.__debug.capeLoad(${pic})`)))
  await js(`window.__debug.skinView(Math.PI - 0.35, 0.1, 60)`)
  await pause(800)
  log.push('pic png: ' + JSON.stringify(await js(`window.__debug.capePngInfo()`)))
  await shot('cape-fit')
  await fsp.writeFile(path.join(dir, 'paint.txt'), log.join('\n'))
  app.quit()
}

/** Какие детали скина надеть на снимках: TEAMING_SNAP_DETAILS=ny — новогодние, иначе список подписей через запятую. */
function snapDetails() {
  const v = process.env.TEAMING_SNAP_DETAILS
  if (v === 'ny') return ['Колпак Деда Мороза', 'Новогодний свитер', 'Полосатый шарф', 'Варежки', 'Гирлянда'].map((k) => t(k))
  return (v || t("Кепка,Очки,Шарф")).split(',')
}

/** Отладка: TEAMING_SNAP=<папка> — снимает скриншоты страниц и выходит. */
async function snapshots(dir) {
  const pause = (ms) => new Promise((r) => setTimeout(r, ms))
  const js = (code) => win.webContents.executeJavaScript(code).catch(() => {})
  const shot = async (name) => fsp.writeFile(path.join(dir, name + '.png'), (await win.webContents.capturePage()).toPNG())
  await fsp.mkdir(dir, { recursive: true })
  if (process.env.TEAMING_SNAP_MAX) win.maximize() // посмотреть, как выглядит во весь экран
  await pause(6000)
  const prevLoader = (await loadSettings(dirs)).loader || 'vanilla'
  // «Версии»: сетка, страница версии, миры, настройки — текстом, плюс один снимок
  {
    const text = async (name) => fsp.writeFile(path.join(dir, name + '.txt'), String(await js(`document.querySelector('.mods-panel')?.innerText`)))
    await js(`document.querySelector('.nav[title="${t('Версии')}"]')?.click()`)
    await pause(2500)
    await text('versions-grid')
    await shot('versions-grid')
    await js(`document.querySelector('.inst-card')?.click()`)
    await pause(2500)
    await text('versions-content')
    await js(`document.querySelectorAll('.mods-panel .cat-top .tabs button')[1]?.click()`)
    await pause(1500)
    await text('versions-worlds')
    await js(`document.querySelectorAll('.mods-panel .cat-top .tabs button')[2]?.click()`)
    await pause(1200)
    await text('versions-settings')
    await shot('versions-settings')
    // каталог: список «Куда ставить» и смена сборки без смены выбранной для «Играть»
    await js(`document.querySelector('.nav[title="${t('Моды')}"]')?.click()`)
    await pause(3000)
    const sel = `[...document.querySelectorAll('.cat-filters select')].map(s => s.title + ': ' + s.options[s.selectedIndex]?.text + ' [' + [...s.options].map(o => o.text).join(' | ') + ']').join('\\n') + '\\n' + document.querySelector('.cat-target')?.innerText`
    const before = await js(sel)
    await js(`(() => { const s = document.querySelector('.cat-filters select[title="${t('Куда ставить')}"]'); const o = [...s.options].find(o => /Fabric/.test(o.text) && !o.selected); s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })) })()`)
    await pause(3000)
    const after = await js(sel)
    const bar = await js(`document.querySelector('.vpick-btn')?.innerText`)
    await fsp.writeFile(path.join(dir, 'catalog-target.txt'), [before, '--- после смены', after, '--- нижняя панель', bar].join('\n'))
  }
  for (const [i, title] of ['Главная', 'Моды', 'Настройки', 'Консоль'].entries()) {
    await js(`document.querySelector('.nav[title="${t(title)}"]')?.click()`)
    await pause(title === 'Моды' ? 2500 : 1200)
    await shot(`${i}-${title}`)
    if (title === 'Моды') {
      await js(`window.__debug.loader('fabric')`)
      await pause(4000)
      await shot(`${i}-Моды-catalog`)
      await js(`document.querySelector('.card-mod')?.click()`)
      await pause(3500)
      await shot(`${i}-Моды-project`)
      await js(`[...document.querySelectorAll('.proj-tabs button')].at(-1)?.click()`)
      await pause(2500)
      await shot(`${i}-Моды-versions`)
      const tab = (n) => js(`document.querySelectorAll('.mods-head .tabs button')[${n}]?.click()`)
      await tab(1)
      await pause(2000)
      await shot(`${i}-Моды-installed`)
      await tab(2)
      await pause(1500)
      await js(`document.querySelector('.inst .btn')?.click()`)
      await pause(800)
      await shot(`${i}-Моды-instances`)
      await fsp.writeFile(path.join(dir, 'mods-instances.txt'), String(await js(`document.querySelector('.mods-panel')?.innerText`)))
      await js(`window.__debug.loader(${JSON.stringify(prevLoader)})`)
    }
  }
  await js(`document.querySelector('.nav[title="${t('Главная')}"]').click()`)
  await pause(900)
  await js(`document.querySelector('.vpick-btn').click()`)
  await pause(1500)
  await shot('4-versions')
  await js(`document.querySelector('.vpick-btn').click(); window.__debug?.typeOpen?.(true); window.__debug?.splat?.()`)
  await pause(900)
  await shot('5-home-open')
  await js(`window.__debug?.typeOpen?.(false); window.__debug?.flash?.()`)
  await pause(500)
  await shot('6-flash')
  await pause(1500)
  // редактор скина: открыть, сгенерировать, надеть детали
  // редактор скина — теперь отдельная вкладка в меню
  await js(`document.querySelector('.nav[title="${t('Скин')}"]')?.click()`)
  await pause(1800)
  await shot('7-skin')
  // какой скин открылся в редакторе: цвет пикселя тела (8,20 — грань правой ноги)
  const px = await win.webContents.executeJavaScript(`(() => { const c = window.__debug?.skinCanvas; if (!c) return 'нет холста'; const d = c.getContext('2d').getImageData(20, 24, 1, 1).data; return [d[0], d[1], d[2], d[3]].join(',') })()`).catch((e) => String(e))
  await fsp.writeFile(path.join(dir, 'skin-pixel.txt'), String(px))
  await js(`document.querySelector('.skin-random')?.click()`)
  await pause(400)
  const hash = () => js(`(() => { const c = window.__debug.skinCanvas; const d = c.getContext('2d').getImageData(0, 0, 64, 64).data; let h = 0; for (let i = 0; i < d.length; i++) h = (h * 31 + d[i]) >>> 0; return h })()`)
  const h0 = await hash()
  await js(`window.__debug.skin0 = Array.from(window.__debug.skinCanvas.getContext('2d').getImageData(0, 0, 64, 64).data)`)
  await js(`[...document.querySelectorAll('.skin-details button')].filter(b => ${JSON.stringify(snapDetails())}.includes(b.textContent.trim())).forEach(b => b.click())`)
  await pause(1200)
  const h1 = await hash()
  const on = await js(`document.querySelectorAll('.skin-details button.on').length`)
  await shot('8-skin-details')
  // повторный клик по тем же деталям — должны сняться
  await js(`[...document.querySelectorAll('.skin-details button')].filter(b => ${JSON.stringify(snapDetails())}.includes(b.textContent.trim())).forEach(b => b.click())`)
  await pause(900)
  const h2 = await hash()
  const off = await js(`document.querySelectorAll('.skin-details button.on').length`)
  const bad = await js(`(() => { const a = window.__debug.skin0, b = window.__debug.skinCanvas.getContext('2d').getImageData(0, 0, 64, 64).data, out = []; for (let k = 0; k < b.length; k += 4) if (a[k] !== b[k] || a[k+1] !== b[k+1] || a[k+2] !== b[k+2] || a[k+3] !== b[k+3]) out.push((k/4)%64 + ',' + Math.floor(k/4/64) + ' было ' + a.slice(k,k+4).join('.') + ' стало ' + Array.from(b.slice(k,k+4)).join('.')); return out.length + ': ' + out.slice(0, 8).join(' | ') })()`)
  await fsp.writeFile(path.join(dir, 'details-bad.txt'), String(bad))
  await fsp.writeFile(path.join(dir, 'details.txt'), `без деталей ${h0}
с деталями ${h1} (подсвечено ${on})
после повторного клика ${h2} (подсвечено ${off})
сняты полностью: ${h0 === h2 && h1 !== h0}`)
  await shot('8g-details-off')
  // крупно: второй слой (кепка, очки, шарф) — проверка краёв
  await js(`window.__debug.skinView(-0.7, 0.15, 40)`)
  await pause(900)
  await shot('8b-skin-close')
  await js(`window.__debug.skinView(2.6, 0.2, 52)`)
  await pause(900)
  await shot('8c-skin-back')
  const dump = await win.webContents.executeJavaScript(`(() => { try { const c = window.__debug.skinCanvas; const d = c.getContext('2d').getImageData(0,0,64,64).data; const rows=[]; for (let y=0;y<64;y++){let r='';for(let x=0;x<64;x++){const i=(y*64+x)*4; r += d[i+3]===0?'.':(d[i+2]>200&&d[i]<150?'P':'#')} rows.push(r)} return rows } catch (e) { return [String(e)] } })()`)
  await fsp.writeFile(path.join(dir, 'texture.txt'), dump.join('\n'))
  for (const [i, yaw] of [1.57, -1.57, 3.14].entries()) {
    await js(`window.__debug.skinView(${yaw}, 0.25, 48)`)
    await pause(700)
    await shot('8d-skin-side' + i)
  }
  // плащ: включить фирменный, посмотреть сзади и сбоку
  if (process.env.TEAMING_SNAP_CAPE) {
    await js(`document.querySelector('.skin-switch')?.click()`)
    await pause(500)
    await js(`[...document.querySelectorAll('.skin-details button')].find(b => b.textContent.trim() === ${JSON.stringify(process.env.TEAMING_SNAP_CAPE)})?.click()`)
    await pause(500)
    if (process.env.TEAMING_SNAP_WALK) await js(`[...document.querySelectorAll('.skin-stage-bar button')].find(b => b.textContent.trim() === 'Ходьба')?.click()`)
    for (const [i, [yaw, pitch]] of [[Math.PI, 0.05], [2.5, 0.2], [1.4, 0.1], [-0.55, 0.1]].entries()) {
      await js(`window.__debug.skinView(${yaw}, ${pitch}, 70)`)
      await pause(1500)
      await shot('8e-cape' + i)
    }
    await js(`document.querySelector('.skin-tools').scrollTop = 600`)
    await pause(500)
    await shot('8f-cape-tools')
  }
  await js(`window.__debug.skinView(-0.55, 0.1, 74)`)
  await pause(600)
  // мазок кистью по центру модели и по развёртке
  await js(`(() => {
    const fire = (el, type, x, y) => el.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, bubbles: true, pointerId: 1, button: 0 }))
    const c = document.querySelector('.skin3d canvas'); const r = c.getBoundingClientRect()
    const cx = r.left + r.width / 2, cy = r.top + r.height * 0.52
    fire(c, 'pointerdown', cx - 30, cy); for (let i = 0; i <= 12; i++) fire(c, 'pointermove', cx - 30 + i * 5, cy); fire(c, 'pointerup', cx + 30, cy)
    fire(c, 'pointermove', cx - 10, cy - 60)
  })()`)
  await pause(900)
  await shot('9-skin-paint')
  app.exit(0)
}

const send = (ch, data) => win && !win.isDestroyed() && win.webContents.send(ch, data)
// игра при запуске пишет тысячи строк: отправляем их окну пачками и только целыми строками
let logBuf = ''
let logTimer = null
function flushLog(all) {
  clearTimeout(logTimer)
  logTimer = null
  const cut = all ? logBuf.length : logBuf.lastIndexOf('\n') + 1
  if (cut) send('game:log', logBuf.slice(0, cut))
  logBuf = logBuf.slice(cut)
}
const logLine = (line) => {
  logBuf += line
  logTimer ||= setTimeout(flushLog, 150)
}

/** Профиль из запроса интерфейса: {mc, loader} или {pack: true}. */
function resolveProfile(p) {
  if (p?.pack) {
    if (!pack) throw new Error(t("Модпак не настроен в brand.config.json"))
    return packProfile(pack)
  }
  if (p?.inst) {
    const m = validKey(p.inst) && instancesMeta(dirs)[p.inst]
    if (!m?.custom) throw new Error(t("Сборка не найдена"))
    return { mc: m.mc, loader: m.loader || 'vanilla', inst: p.inst }
  }
  return { mc: p.mc, loader: p.loader || 'vanilla' }
}

// Окно
ipcMain.on('win:min', () => win.minimize())
ipcMain.on('win:max', () => (win.isMaximized() ? win.unmaximize() : win.maximize()))
ipcMain.on('win:close', () => win.close())

// Данные
ipcMain.handle('brand:get', async () => {
  const soon = (ms) => Promise.race([packReady, new Promise((r) => setTimeout(r, ms))])
  await soon(1500)
  // GitHub отвечает долго — открываемся с последним сохранённым описанием, свежее подтянется само
  pack ||= await cachedPack(dirs, brand)
  if (!pack) await soon(5000)
  return { ...brand, modpack: pack, curseforgeApiKey: undefined, curseforge: !!cfKey }
})
ipcMain.handle('skin:head', async (_e, name) => {
  if (!/^\w{1,16}$/.test(name || '')) return null
  if ((await loadSettings(dirs)).onlineHeads === false) return null // игрок отключил: ник не отправляем
  try {
    const res = await fetch(`https://mc-heads.net/avatar/${name}/8`, { signal: AbortSignal.timeout(8000) })
    if (!res.ok) return null
    return 'data:image/png;base64,' + Buffer.from(await res.arrayBuffer()).toString('base64')
  } catch {
    return null
  }
})
/** Ключ входа для игры: ключ этого компьютера; плюс прежний ключ — для перепривязки ника. */
function keyArgs() {
  // ник привязан к ключу этого компьютера (у тех, кто успел войти по паролю в 0.1.6–0.1.7, — к ключу из пароля, он тоже лежит здесь)
  const key = identityFiles(dirs).key || ensureIdentity(dirs).file
  const prev = identityFiles(dirs).prev
  return [`-Dteaming.key=${key}`, ...(prev ? [`-Dteaming.prevKey=${prev}`] : [])]
}

/** Свой скин из редактора — мод Teaming Guard отправит его серверу, а тот разошлёт всем. */
async function skinArgs() {
  const png = path.join(dirs.root, 'skins', 'skin.png')
  try {
    await fsp.access(png)
  } catch {
    return []
  }
  let slim = false
  try {
    slim = !!JSON.parse(await fsp.readFile(path.join(dirs.root, 'skins', 'skin.json'), 'utf8')).slim
  } catch {}
  const cape = path.join(dirs.root, 'skins', 'cape.png')
  const hasCape = await fsp.access(cape).then(() => true, () => false)
  return [`-Dteaming.skin=${png}`, `-Dteaming.skinSlim=${slim}`, ...(hasCape ? [`-Dteaming.cape=${cape}`] : [])]
}

// Свой скин: хранится в .teaming/skins/skin.png (+ skin.json с типом модели)
const skinDir = () => path.join(dirs.root, 'skins')
ipcMain.handle('skin:get', async () => {
  try {
    const png = await fsp.readFile(path.join(skinDir(), 'skin.png'))
    let meta = {}
    try {
      meta = JSON.parse(await fsp.readFile(path.join(skinDir(), 'skin.json'), 'utf8'))
    } catch {}
    let cape = null
    try {
      cape = 'data:image/png;base64,' + (await fsp.readFile(path.join(skinDir(), 'cape.png'))).toString('base64')
    } catch {}
    return { png: 'data:image/png;base64,' + png.toString('base64'), slim: !!meta.slim, cape }
  } catch {
    return null
  }
})
ipcMain.handle('skin:save', async (_e, { png, slim, cape }) => {
  const m = /^data:image\/png;base64,(.+)$/.exec(png || '')
  if (!m) throw new Error(t("Нужна картинка PNG"))
  await fsp.mkdir(skinDir(), { recursive: true })
  await fsp.writeFile(path.join(skinDir(), 'skin.png'), Buffer.from(m[1], 'base64'))
  await fsp.writeFile(path.join(skinDir(), 'skin.json'), JSON.stringify({ slim: !!slim, updated: new Date().toISOString() }, null, 2))
  // плащ: есть — сохраняем, выключен — удаляем файл
  const c = /^data:image\/png;base64,(.+)$/.exec(cape || '')
  if (c) await fsp.writeFile(path.join(skinDir(), 'cape.png'), Buffer.from(c[1], 'base64'))
  else await fsp.rm(path.join(skinDir(), 'cape.png'), { force: true })
  return true
})
ipcMain.handle('skin:reset', async () => {
  await fsp.rm(skinDir(), { recursive: true, force: true })
  return true
})
ipcMain.handle('system:info', () => ({ totalMb, gameDir: dirs.game, platform: process.platform }))
// Отладка: TEAMING_LANG=<код> — показать лаунчер на этом языке, не меняя язык в настройках игрока
const TEST_LANG = process.env.TEAMING_LANG
// Отладка: TEAMING_THEME=<оформление> — так же, не трогая настройки игрока
const TEST_THEME = process.env.TEAMING_THEME
ipcMain.handle('settings:get', async () => {
  const s = await loadSettings(dirs)
  return { ...s, ...(TEST_LANG ? { lang: TEST_LANG } : {}), ...(TEST_THEME ? { theme: TEST_THEME } : {}) }
})
ipcMain.handle('settings:set', async (_e, s) => {
  if (TEST_THEME) s = { ...s, theme: (await loadSettings(dirs)).theme }
  if (TEST_LANG) s = { ...s, lang: (await loadSettings(dirs)).lang }
  else if (s?.lang) setLang(s.lang)
  return saveSettings(dirs, s)
})
ipcMain.handle('versions:list', () => listVersions(dirs))
ipcMain.handle('loaders:support', () => loaderSupport())
ipcMain.handle('server:ping', async (_e, { address, port }) => {
  try {
    return { ok: true, ...(await pingServer(address, port)) }
  } catch (e) {
    return { ok: false, error: e.message }
  }
})

/** Открыть папку в Проводнике; если Windows отказала — показать её выделенной в родительской папке. */
async function openDir(p) {
  await fsp.mkdir(p, { recursive: true })
  const err = await shell.openPath(p)
  if (err) {
    logLine(`[TEAMING] Не удалось открыть папку ${p}: ${err}
`)
    shell.showItemInFolder(p)
  }
  return err
}
ipcMain.handle('open:folder', (_e, sub) => openDir(path.join(dirs.game, sub || '')))
ipcMain.handle('open:instance', (_e, { profile, sub }) => openDir(path.join(instanceDir(dirs, resolveProfile(profile)), sub || '')))
// отчёт о последнем вылете: открыть или скопировать (только тот файл, что нашёл сам лаунчер)
let lastCrash = null
ipcMain.handle('crash:open', () => lastCrash && shell.openPath(lastCrash))
ipcMain.handle('crash:copy', async () => {
  if (!lastCrash) return false
  clipboard.writeText(await fsp.readFile(lastCrash, 'utf8'))
  return true
})
ipcMain.handle('open:link', (_e, url) => {
  if (/^https?:\/\//.test(url)) return shell.openExternal(url)
})

// Моды
const wrap = (fn) => async (_e, arg) => {
  try {
    return { ok: true, ...(await fn(arg)) }
  } catch (e) {
    const locked = ['EBUSY', 'EPERM', 'EACCES'].includes(e.code)
    return { ok: false, error: locked ? t("Файл занят — закрой игру и попробуй ещё раз") : e.message, code: e.code, url: e.url }
  }
}
// изменения в одной сборке — по очереди: иначе две установки разом затирают записи друг друга
const dirQueue = new Map()
function inDir(dir, fn) {
  const run = (dirQueue.get(dir) || Promise.resolve()).then(fn)
  dirQueue.set(dir, run.catch(() => {}))
  return run
}
const TYPES_OK = ['mod', 'resourcepack', 'shader', 'datapack', 'modpack']
const typeArg = (type) => (TYPES_OK.includes(type) ? type : 'mod')
const gameDirOf = (profile) => instanceDir(dirs, resolveProfile(profile))
ipcMain.handle(
  'mods:search',
  wrap(async ({ source, type, query, profile, mc, loader, categories, sort, offset }) => {
    // фильтры каталога; если не заданы — версия и загрузчик выбранной сборки
    const p = profile ? resolveProfile(profile) : {}
    return searchMods({
      source,
      type: typeArg(type),
      query,
      mc: mc === undefined ? p.mc : mc,
      loader: loader === undefined ? p.loader : loader,
      categories: Array.isArray(categories) ? categories.slice(0, 10).map(String) : [],
      sort,
      offset,
      cfKey
    })
  })
)
ipcMain.handle('mods:categories', wrap(async ({ source, type }) => ({ list: await getCategories({ source, type: typeArg(type), cfKey }) })))
ipcMain.handle('mods:project', wrap(async ({ source, id }) => ({ project: await getProject({ source, id: String(id), cfKey }) })))
ipcMain.handle(
  'mods:versions',
  wrap(async ({ source, id, type, mc, loader }) => ({ versions: await getVersions({ source, id: String(id), type: typeArg(type), mc, loader, cfKey }) }))
)
ipcMain.handle(
  'mods:install',
  wrap(async ({ source, id, version, type, profile, mc, loader, world }) => {
    type = typeArg(type)
    const onLog = (w) => logLine(`[TEAMING] ${w}
`)
    if (type === 'modpack') {
      const r = await importModpack(dirs, { source, id: String(id), version }, { mc, loader, cfKey, onProgress: (x) => send('mods:progress', x), onLog: logLine }).finally(() =>
        send('mods:progress', null)
      )
      return { instance: r.key, name: r.name, failed: r.failed }
    }
    const p = resolveProfile(profile)
    if (type === 'mod' && p.loader === 'vanilla') throw new Error(t("Моды работают только с Fabric или Forge"))
    if (type === 'mod' && p.pack) throw new Error(t("В модпак нельзя добавлять свои моды — сервер не пустит. Поставь их в отдельную сборку Fabric/Forge"))
    const gameDir = instanceDir(dirs, p)
    const installed = await inDir(gameDir, () => installMod({ source, id: String(id), version }, { mc: p.mc, loader: p.loader, gameDir, cfKey, type, world, onWarn: onLog }))
    return { installed }
  })
)
ipcMain.handle('mods:list', wrap(async ({ profile, type, world }) => ({ mods: await listContent(gameDirOf(profile), typeArg(type), world) })))
ipcMain.handle(
  'mods:remove',
  wrap(async ({ profile, file, type, world }) => {
    const p = resolveProfile(profile)
    if (p.pack && typeArg(type) === 'mod') throw new Error(t("Моды нашего модпака менять нельзя — сервер не пустит"))
    const dir = instanceDir(dirs, p)
    return inDir(dir, () => removeContent(dir, file, typeArg(type), world))
  })
)
ipcMain.handle(
  'mods:toggle',
  wrap(async ({ profile, file, enabled, type, world }) => {
    const p = resolveProfile(profile)
    if (p.pack && typeArg(type) === 'mod') throw new Error(t("Моды нашего модпака менять нельзя — сервер не пустит"))
    const dir = instanceDir(dirs, p)
    return inDir(dir, () => toggleContent(dir, file, enabled, typeArg(type), world))
  })
)
ipcMain.handle(
  'mods:updates',
  wrap(async ({ profile, type, world }) => {
    const p = resolveProfile(profile)
    const dir = instanceDir(dirs, p)
    return { updates: await inDir(dir, () => checkUpdates(dir, typeArg(type), { mc: p.mc, loader: p.loader, cfKey, world })) }
  })
)

// Сборки: свои настройки, время игры, свои сборки
ipcMain.handle('inst:list', wrap(async () => ({ list: await listInstances(dirs, pack) })))
ipcMain.handle('inst:create', wrap(async ({ name, mc, loader }) => ({ key: await createInstance(dirs, { name, mc, loader }) })))
ipcMain.handle(
  'inst:update',
  wrap(async ({ key, name, mc, loader, settings }) => {
    if (!validKey(key)) throw new Error(t("Сборка не найдена"))
    const cur = instancesMeta(dirs)[key] || {}
    // mc/loader берём из интерфейса только для записей без них (автосборки); у своих сборок они не меняются
    const patch = { mc: cur.mc || mc, loader: cur.loader || loader }
    if (settings === null) patch.settings = null
    else if (settings) patch.settings = Object.fromEntries(OVERRIDABLE.filter((k) => k in settings).map((k) => [k, settings[k]]))
    if (name !== undefined && cur.custom) patch.name = String(name).trim().slice(0, 60) || cur.name
    return { meta: await patchInstance(dirs, key, patch) }
  })
)
ipcMain.handle('inst:worlds', wrap(async ({ profile }) => ({ worlds: await listWorlds(gameDirOf(profile)) })))
ipcMain.handle(
  'inst:delete',
  wrap(async ({ key }) => {
    if (game || launching || packBusy) throw new Error(t("Сначала закрой игру — потом удаляй сборку"))
    return deleteInstance(dirs, key, pack && packProfile(pack).pack)
  })
)

// Модпак
ipcMain.handle('pack:status', async () => {
  await refreshPack()
  return pack ? packStatus(dirs, pack) : null
})
ipcMain.handle(
  'pack:install',
  wrap(async () => {
    await refreshPack()
    if (!pack) throw new Error(t("Модпак не настроен"))
    if (packBusy) throw new Error(t("Модпак уже устанавливается"))
    packBusy = true
    try {
      const r = await installPack(dirs, pack, { cfKey, onProgress: (p) => send('pack:progress', p), onLog: logLine })
      return { failed: r.failed }
    } finally {
      packBusy = false
      send('pack:progress', null)
    }
  })
)

// Игра
ipcMain.handle('game:launch', async (_e, { profile, server }) => {
  if (game || launching) return { ok: false, error: t("Игра уже запущена") }
  if (packBusy) return { ok: false, error: t("Подожди, модпак ещё устанавливается") }
  launching = true
  const settings = await loadSettings(dirs)
  const onProgress = (p) => send('game:progress', p)
  send('game:state', { state: 'preparing' })
  try {
    const serverPack = server && brand.server && (brand.modpack?.server || pack?.server) &&
      server.address === brand.server.address && (server.port || 25565) === (brand.server.port || 25565)
    let rp
    let prepared
    if (profile?.pack || serverPack) {
      await refreshPack()
      if (!pack || (serverPack && pack.offline && brand.modpack?.server &&
        (pack.minecraft !== brand.modpack.minecraft || pack.loader !== brand.modpack.loader))) {
        throw new Error(t("Не удалось получить модпак — проверь интернет"))
      }
      rp = packProfile(pack)
      const st = await packStatus(dirs, pack)
      // пак из GitHub проверяем при каждом запуске: докачать изменённое и убрать лишние моды в карантин
      if (!st.upToDate || pack.source === 'github') {
        packBusy = true
        try {
          prepared = await installPack(dirs, pack, { cfKey, onProgress, onLog: logLine })
        } finally {
          packBusy = false
        }
      } else prepared = await prepareProfile(dirs, rp, onProgress, logLine)
      if (serverPack && (prepared.failed || st.failed).length) throw new Error(t("Модпак скачался не полностью — подробности в консоли"))
    } else {
      rp = resolveProfile(profile)
      prepared = await prepareProfile(dirs, rp, onProgress, logLine)
    }

    // наш сервер — первым в «Сетевой игре» (серверы игрока остаются)
    await ensureServerEntry(prepared.gameDir, brand.server).catch((e) => logLine(`[TEAMING] servers.dat: ${e.message}\n`))

    const instKey = instanceKey(rp)
    const startedAt = Date.now()
    const child = await launchGame({
      dirs,
      // свои настройки сборки (память, разрешение, Java) поверх общих
      settings: applyOverrides(settings, instancesMeta(dirs)[instKey]),
      versionId: prepared.versionId,
      gameDir: prepared.gameDir,
      server,
      onProgress,
      onLog: logLine,
      extraJvm: [`-Dteaming.launcher=${app.getVersion()}`, ...keyArgs(), ...(await skinArgs())]
    })
    game = child
    closing = false
    send('game:state', { state: 'running', pid: child.pid })
    const { mc, loader } = rp
    const core = { fabric: 'Fabric', forge: 'Forge', neoforge: 'NeoForge', quilt: 'Quilt' }[loader]
    setPresence({ details: server ? t("На сервере {0}", [brand.server.name]) : t("В игре"), state: `Minecraft ${mc}${core ? ' · ' + core : ''}`, timestamps: { start: Date.now() } })
    if (settings.hideOnLaunch && !process.env.TEAMING_TEST_LAUNCH) setTimeout(() => game && win?.hide(), 4000)
    const over = (state) => {
      idlePresence()
      flushLog(true)
      if (quitAfterGame && !state.crash && !state.error) return app.quit()
      quitAfterGame = false
      win.show()
      send('game:state', { state: 'idle', ...state })
    }
    child.on('exit', async (code) => {
      game = null
      await addPlaytime(dirs, instKey, Date.now() - startedAt, { mc, loader }).catch(() => {})
      // вылет — находим отчёт и коротко объясняем причину
      const crash = code && !closing ? await findCrash(prepared.gameDir, startedAt).catch(() => null) : null
      if (closing || crash?.kind === 'slowExit') return over({ code: 0 }) // закрыли сами или закрывалась долго — не ошибка
      if (crash) lastCrash = crash.file
      over({ code, crash })
    })
    child.on('error', (err) => {
      if (child.pid) return logLine(`[TEAMING] ${err.message}\n`) // игра жива — это не удалось её закрыть
      game = null
      over({ code: -1, error: err.message })
    })
    return { ok: true }
  } catch (e) {
    send('game:state', { state: 'idle', error: e.message })
    logLine(`[TEAMING] Ошибка: ${e.stack || e.message}\n`)
    return { ok: false, error: e.message }
  } finally {
    launching = false
  }
})

// Обновления лаунчера
ipcMain.handle('update:state', () => updater?.state())
ipcMain.handle('update:check', () => updater?.check())
ipcMain.handle('update:install', () => updater?.install())

// сначала просим игру закрыться, как крестиком: она сохранит мир. Второе нажатие — закрываем силой
ipcMain.handle('game:kill', () => {
  if (!game) return null
  const child = game
  if (process.platform !== 'win32' || closing) return child.kill() && 'killed'
  closing = true
  execFile('taskkill', ['/PID', String(child.pid)], { windowsHide: true }, (err) => err && child.kill()) // окна ещё нет — просить некого
  return 'closing'
})

app.whenReady().then(async () => {
  // язык сообщений из главного процесса (ошибки, прогресс) — тот же, что в окне
  setLang(process.env.TEAMING_LANG || (await loadSettings(dirs)).lang || detectLang(app.getLocale()))
  createWindow()
  idlePresence()
  updater = initUpdater({ brand, send, canRestart: () => !game && !launching && !packBusy })
  if (process.env.TEAMING_UPDATE_TEST) updateTest(process.env.TEAMING_UPDATE_TEST)
  // Отладка: TEAMING_UPDATE_AUTOINSTALL=1 — как только обновление скачано, «нажать» перезапуск
  if (process.env.TEAMING_UPDATE_AUTOINSTALL) {
    const t = setInterval(() => updater.state().status === 'ready' && updater.install() && clearInterval(t), 500)
  }
})

/** Отладка: TEAMING_UPDATE_TEST=<файл> — ждёт, пока обновление скачается (до 90 с), пишет состояние. */
async function updateTest(out) {
  const states = []
  const t0 = Date.now()
  while (Date.now() - t0 < 90000) {
    const st = updater.state()
    const last = states[states.length - 1]
    if (!last || last.status !== st.status || last.percent !== st.percent) states.push({ t: Date.now() - t0, ...st })
    if (st.status === 'ready' || (st.status === 'error' && Date.now() - t0 > 8000)) break
    await new Promise((r) => setTimeout(r, 200))
  }
  await new Promise((r) => setTimeout(r, 1200))
  await fsp.writeFile(out + '.png', (await win.webContents.capturePage()).toPNG())
  await fsp.writeFile(out, JSON.stringify(states, null, 2))
  app.exit(0)
}
app.on('window-all-closed', () => {
  if (!game) app.quit()
})
