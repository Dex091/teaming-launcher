import { useEffect, useMemo, useRef, useState } from 'react'
import SkinViewer from '../skin/SkinViewer.jsx'
import { SIZE, parts, faces, upgradeLegacy, mirrorPixel } from '../skin/uv.js'
import { randomSkin, DETAILS, addDetail, clearOverlay, blank, parseHex, blankCape, drawCape, randomCape, CAPE_DESIGNS, capeFaces, CAPE_W, CAPE_H } from '../skin/generate.js'
import { t } from '../../../shared/i18n/index.js'

const api = window.teaming
const SCALE = 6 // увеличение плоской развёртки

const TOOLS = [
  ['pencil', t("Кисть"), 'B'],
  ['eraser', t("Ластик"), 'E'],
  ['fill', t("Заливка"), 'G'],
  ['picker', t("Пипетка"), 'I'],
  ['rotate', t("Вращать"), 'R']
]
const SWATCHES = ['#14141a', '#3a3a46', '#8a8a99', '#f4f4f8', '#ff6a3d', '#ff4da0', '#6b4dff', '#3c9bff', '#3cbe78', '#ffc93c', '#7a5034', '#f0c3a0', '#c68c64', '#5a3a28', '#e0304f', '#00b4c0']

const toHex = (r, g, b) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')

/** Прямоугольник грани, в который попадает пиксель (чтобы заливка не перетекала на соседние грани). */
function faceRect(px, py, slim) {
  for (const p of parts(slim))
    for (const layer of ['uv', 'ov'])
      for (const r of Object.values(faces(p[layer], p.w, p.h, p.d)))
        if (px >= r[0] && py >= r[1] && px < r[0] + r[2] && py < r[1] + r[3]) return Object.assign(r, { ov: layer === 'ov' })
  return null
}

/** Грань плаща, в которую попадает пиксель (для заливки). */
function capeRect(px, py) {
  for (const r of Object.values(capeFaces())) if (px >= r[0] && py >= r[1] && px < r[0] + r[2] && py < r[1] + r[3]) return r
  // область элитр (22,0)–(46,22): заливка в её пределах
  if (px >= 22 && px < 46 && py < 22) return [22, 0, 24, 22]
  return null
}

export default function Skin({ toast, onSaved }) {
  const work = useMemo(() => blank(), [])
  const capeWork = useMemo(() => blankCape(), [])
  const [capeOn, setCapeOn] = useState(false)
  const [color2, setColor2] = useState('#6b4dff')
  const capeFlat = useRef(null)
  const capeFileRef = useRef(null)
  window.__debug = { ...(window.__debug || {}), skinCanvas: work }
  const [version, setVersion] = useState(0)
  const [slim, setSlim] = useState(false)
  const [tool, setTool] = useState('pencil')
  const [color, setColor] = useState('#ff6a3d')
  const [layer, setLayer] = useState('base')
  const [mirror, setMirror] = useState(false)
  const [overlay, setOverlay] = useState(true)
  const [walk, setWalk] = useState(false)
  const [detailOwn, setDetailOwn] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [recent, setRecent] = useState([])
  const hist = useRef({ past: [], future: [] })
  const flat = useRef(null)
  const fileRef = useRef(null)

  const bump = () => {
    setVersion((v) => v + 1)
    setDirty(true)
  }
  // история хранит и скин, и плащ — «Отменить» работает для обоих
  const capeOnRef = useRef(false)
  capeOnRef.current = capeOn
  const grab = () => ({
    skin: work.getContext('2d').getImageData(0, 0, SIZE, SIZE),
    cape: capeWork.getContext('2d').getImageData(0, 0, CAPE_W, CAPE_H),
    capeOn: capeOnRef.current
  })
  const snapshot = () => {
    const h = hist.current
    h.past.push(grab())
    if (h.past.length > 60) h.past.shift()
    h.future = []
  }
  const restore = (from, to) => {
    const img = from.pop()
    if (!img) return
    to.push(grab())
    work.getContext('2d').putImageData(img.skin, 0, 0)
    capeWork.getContext('2d').putImageData(img.cape, 0, 0)
    setCapeOn(img.capeOn)
    bump()
  }
  const undo = () => restore(hist.current.past, hist.current.future)
  const redo = () => restore(hist.current.future, hist.current.past)

  const loadImage = async (src, slimFlag) => {
    const img = new Image()
    img.src = src
    await img.decode()
    if (img.width !== 64 || (img.height !== 64 && img.height !== 32)) throw new Error(t("Скин должен быть 64×64 или 64×32, а не {0}×{1}", [img.width, img.height]))
    const x = work.getContext('2d')
    x.clearRect(0, 0, SIZE, SIZE)
    x.drawImage(img.height === 32 ? upgradeLegacy(img) : img, 0, 0)
    if (slimFlag !== undefined) setSlim(slimFlag)
  }

  /** Плащ из PNG: 64×32 (обычный), 22×17 (старый формат) или крупнее в пропорции 2:1 (HD). */
  const loadCape = async (src) => {
    const img = new Image()
    img.src = src
    await img.decode()
    const old = img.width === 22 && img.height === 17
    if (!old && img.width !== img.height * 2) throw new Error(t("Плащ должен быть 64×32 (или 22×17), а не {0}×{1}", [img.width, img.height]))
    const x = capeWork.getContext('2d')
    x.imageSmoothingEnabled = false
    x.clearRect(0, 0, CAPE_W, CAPE_H)
    if (old) x.drawImage(img, 0, 0)
    else x.drawImage(img, 0, 0, CAPE_W, CAPE_H)
    setCapeOn(true)
  }

  // стартуем с сохранённого скина или со случайного
  useEffect(() => {
    api.skin.get().then(async (s) => {
      // сохранённый скин — его; если скина ещё нет — случайный, чтобы было с чего начать
      if (s?.png) await loadImage(s.png, s.slim).catch(() => {})
      else {
        const r = randomSkin()
        work.getContext('2d').drawImage(r.canvas, 0, 0)
        setSlim(r.slim)
      }
      // плащ — отдельно от скина
      if (s?.cape) await loadCape(s.cape).catch(() => {})
      setVersion((v) => v + 1)
    })
  }, [])

  // плоская развёртка
  useEffect(() => {
    const c = flat.current
    if (!c) return
    const x = c.getContext('2d')
    x.imageSmoothingEnabled = false
    x.clearRect(0, 0, c.width, c.height)
    for (let j = 0; j < SIZE / 4; j++) for (let i = 0; i < SIZE / 4; i++) {
      x.fillStyle = (i + j) % 2 ? 'rgba(255,255,255,0.035)' : 'rgba(255,255,255,0.015)'
      x.fillRect(i * 4 * SCALE, j * 4 * SCALE, 4 * SCALE, 4 * SCALE)
    }
    x.drawImage(work, 0, 0, SIZE * SCALE, SIZE * SCALE)
    // контуры граней выбранного слоя
    x.lineWidth = 1
    for (const p of parts(slim))
      for (const [lay, col] of [['uv', 'rgba(255,255,255,0.22)'], ['ov', 'rgba(255,140,90,0.35)']]) {
        x.strokeStyle = (lay === 'ov') === (layer === 'overlay') ? col : 'rgba(255,255,255,0.06)'
        for (const r of Object.values(faces(p[lay], p.w, p.h, p.d))) x.strokeRect(r[0] * SCALE + 0.5, r[1] * SCALE + 0.5, r[2] * SCALE - 1, r[3] * SCALE - 1)
      }
  }, [version, slim, layer])

  // развёртка плаща
  useEffect(() => {
    const c = capeFlat.current
    if (!c) return
    const x = c.getContext('2d')
    x.imageSmoothingEnabled = false
    x.clearRect(0, 0, c.width, c.height)
    const k = c.width / CAPE_W
    for (let j = 0; j < CAPE_H / 2; j++)
      for (let i = 0; i < CAPE_W / 2; i++) {
        x.fillStyle = (i + j) % 2 ? 'rgba(255,255,255,0.035)' : 'rgba(255,255,255,0.015)'
        x.fillRect(i * 2 * k, j * 2 * k, 2 * k, 2 * k)
      }
    x.drawImage(capeWork, 0, 0, c.width, c.height)
    x.strokeStyle = 'rgba(255,255,255,0.22)'
    for (const r of Object.values(capeFaces())) x.strokeRect(r[0] * k + 0.5, r[1] * k + 0.5, r[2] * k - 1, r[3] * k - 1)
    // область элитр
    x.strokeStyle = 'rgba(255,140,90,0.3)'
    x.strokeRect(22 * k + 0.5, 0.5, 24 * k - 1, 22 * k - 1)
  }, [version, capeOn])

  // ─── инструменты ───
  const stroke = useRef(null)
  const setPx = (x, X, Y) => {
    if (tool === 'eraser') x.clearRect(X, Y, 1, 1)
    else {
      x.fillStyle = color
      x.fillRect(X, Y, 1, 1)
    }
  }
  const apply = (X, Y, phase, target = 'skin') => {
    if (phase === 'end') {
      stroke.current = null
      return
    }
    const isCape = target === 'cape'
    const x = (isCape ? capeWork : work).getContext('2d')
    const W = isCape ? CAPE_W : SIZE
    const H = isCape ? CAPE_H : SIZE
    if (tool === 'picker') {
      const d = x.getImageData(X, Y, 1, 1).data
      if (d[3] > 0) {
        setColor(toHex(d[0], d[1], d[2]))
        setTool('pencil')
      }
      return
    }
    if (phase === 'start') {
      snapshot()
      stroke.current = { last: null }
      if (tool !== 'eraser') setRecent((r) => [color, ...r.filter((c) => c !== color)].slice(0, 8))
    }
    if (tool === 'fill') {
      if (phase !== 'start') return
      const rect = isCape ? capeRect(X, Y) : faceRect(X, Y, slim)
      if (!rect) return
      const img = x.getImageData(0, 0, W, H)
      const at = (a, b) => img.data.slice((b * W + a) * 4, (b * W + a) * 4 + 4).join()
      const target = at(X, Y)
      const [r, g, b] = parseHex(color)
      const seen = new Set()
      const q = [[X, Y]]
      while (q.length) {
        const [a, c] = q.pop()
        if (a < rect[0] || c < rect[1] || a >= rect[0] + rect[2] || c >= rect[1] + rect[3]) continue
        const k = c * W + a
        if (seen.has(k) || at(a, c) !== target) continue
        seen.add(k)
        img.data.set([r, g, b, 255], k * 4)
        q.push([a + 1, c], [a - 1, c], [a, c + 1], [a, c - 1])
      }
      x.putImageData(img, 0, 0)
      bump()
      return
    }
    // кисть/ластик: соединяем точки линией, чтобы быстрые движения не оставляли пропусков
    const pts = []
    const last = stroke.current?.last
    if (last && Math.abs(last[0] - X) + Math.abs(last[1] - Y) < 6) {
      const n = Math.max(Math.abs(X - last[0]), Math.abs(Y - last[1]))
      for (let i = 1; i <= n; i++) pts.push([Math.round(last[0] + ((X - last[0]) * i) / n), Math.round(last[1] + ((Y - last[1]) * i) / n)])
    } else pts.push([X, Y])
    for (const [a, c] of pts) {
      setPx(x, a, c)
      if (mirror && !isCape) {
        const m = mirrorPixel(a, c, slim)
        if (m) setPx(x, m[0], m[1])
      }
    }
    if (stroke.current) stroke.current.last = [X, Y]
    bump()
  }

  // мышь на плоской развёртке
  const flatDown = useRef(false)
  const flatPos = (e) => {
    const r = flat.current.getBoundingClientRect()
    return [Math.floor(((e.clientX - r.left) / r.width) * SIZE), Math.floor(((e.clientY - r.top) / r.height) * SIZE)]
  }
  const flatValid = ([X, Y]) => {
    const rect = faceRect(X, Y, slim)
    if (!rect) return false
    return tool === 'picker' || rect.ov === (layer === 'overlay')
  }

  // горячие клавиши
  useEffect(() => {
    const k = (e) => {
      if (e.target.tagName === 'INPUT') return
      if (e.ctrlKey && e.code === 'KeyZ') return e.preventDefault(), e.shiftKey ? redo() : undo()
      if (e.ctrlKey && e.code === 'KeyY') return e.preventDefault(), redo()
      const t = TOOLS.find((q) => 'Key' + q[2] === e.code)
      if (t && !e.ctrlKey) setTool(t[0])
      if (e.code === 'KeyM') setMirror((v) => !v)
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  })

  // ─── действия ───
  const doRandom = () => {
    snapshot()
    setWorn([])
    const r = randomSkin()
    const x = work.getContext('2d')
    x.clearRect(0, 0, SIZE, SIZE)
    x.drawImage(r.canvas, 0, 0)
    setSlim(r.slim)
    bump()
  }
  // надетые детали по порядку: какие пиксели каждая поменяла (k → [было, стало]) — чтобы повторный клик её снял
  // список в ref: несколько быстрых кликов подряд видят актуальный список, а не устаревший снимок состояния
  const wornRef = useRef([])
  const [, setWornVer] = useState(0)
  const setWorn = (list) => {
    wornRef.current = list
    setWornVer((v) => v + 1)
  }
  const isWorn = (id) => wornRef.current.some((w) => w.id === id)
  const doDetail = (d) => {
    snapshot()
    const x = work.getContext('2d')
    const worn = wornRef.current
    const at = worn.findIndex((w) => w.id === d.id)
    if (at >= 0) {
      const me = worn[at]
      const img = x.getImageData(0, 0, SIZE, SIZE)
      for (const [k, [before, after]] of me.px) {
        // детали, надетые позже и закрывшие этот пиксель: под ними теперь то, что было под снимаемой
        for (const later of worn.slice(at + 1)) {
          const e = later.px.get(k)
          if (e && e[0].join() === after.join()) e[0] = before
        }
        // сам пиксель возвращаем, только если он всё ещё такой, каким его сделала деталь
        if (img.data.slice(k, k + 4).join() === after.join()) img.data.set(before, k)
      }
      x.putImageData(img, 0, 0)
      setWorn(worn.filter((w) => w.id !== d.id))
    } else {
      const before = x.getImageData(0, 0, SIZE, SIZE).data
      addDetail(work, d.id, detailOwn ? color : d.color, slim)
      const after = x.getImageData(0, 0, SIZE, SIZE).data
      const px = new Map()
      for (let k = 0; k < after.length; k += 4)
        if (before[k] !== after[k] || before[k + 1] !== after[k + 1] || before[k + 2] !== after[k + 2] || before[k + 3] !== after[k + 3])
          px.set(k, [Array.from(before.slice(k, k + 4)), Array.from(after.slice(k, k + 4))])
      setWorn([...worn, { id: d.id, px }])
      setOverlay(true)
    }
    bump()
  }
  const doClearOverlay = () => {
    snapshot()
    clearOverlay(work, slim)
    setWorn([])
    bump()
  }
  const onFile = async (e) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    snapshot()
    try {
      await loadImage(URL.createObjectURL(f))
      setWorn([])
      bump()
      toast('ok', t("Скин загружен — можно дорабатывать"))
    } catch (err) {
      hist.current.past.pop()
      toast('error', err.message)
    }
  }
  const doCape = (design) => {
    snapshot()
    drawCape(capeWork, design, color, color2)
    setCapeOn(true)
    bump()
  }
  const doRandomCape = () => {
    snapshot()
    randomCape(capeWork)
    setCapeOn(true)
    bump()
  }
  const toggleCape = () => {
    snapshot()
    // включаем пустой плащ — сразу рисуем фирменный, чтобы было что видеть
    const empty = !capeWork.getContext('2d').getImageData(0, 0, CAPE_W, CAPE_H).data.some((v, i) => i % 4 === 3 && v > 0)
    if (!capeOn && empty) drawCape(capeWork, 'teaming')
    setCapeOn((v) => !v)
    bump()
  }
  const onCapeFile = async (e) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    snapshot()
    try {
      await loadCape(URL.createObjectURL(f))
      bump()
      toast('ok', t("Плащ загружен"))
    } catch (err) {
      hist.current.past.pop()
      toast('error', err.message)
    }
  }
  const save = async () => {
    try {
      await api.skin.save(work.toDataURL('image/png'), slim, capeOn ? capeWork.toDataURL('image/png') : null)
      setDirty(false)
      onSaved?.()
      toast('ok', t("Скин сохранён"))
    } catch (e) {
      toast('error', e.message)
    }
  }
  const download = () => {
    const a = document.createElement('a')
    a.href = work.toDataURL('image/png')
    a.download = 'teaming-skin.png'
    a.click()
  }

  const paintTool = tool !== 'rotate'

  return (
    <div className="skin-page">
      <div className="page-head">
        <h1>
          <span className="idx">05</span>{t("Скин")}
        </h1>
        <div className="skin-head-actions">
          <button className="btn" onClick={() => fileRef.current.click()}>
            {t("Загрузить PNG")}
          </button>
          <button className="btn" onClick={download}>
            {t("Скачать")}
          </button>
          <button className="play skin-save" onClick={save} disabled={!dirty}>
            {dirty ? t("Сохранить") : t("Сохранено")}
          </button>
          <input ref={fileRef} type="file" accept="image/png" hidden onChange={onFile} />
        </div>
      </div>

      <div className="skin-grid">
        {/* 3D */}
        <section className="skin-stage">
          <SkinViewer canvas={work} capeCanvas={capeWork} cape={capeOn} slim={slim} version={version} overlay={overlay} layer={layer} paint={paintTool} pose={walk ? 'walk' : 'stand'} color={color} eraser={tool === 'eraser'} onStroke={apply} />
          <div className="skin-stage-bar">
            <div className="seg">
              <button className={!slim ? 'on' : ''} onClick={() => setSlim(false)}>
                {t("Классика")}
              </button>
              <button className={slim ? 'on' : ''} onClick={() => setSlim(true)}>
                {t("Тонкие руки")}
              </button>
            </div>
            <div className="seg">
              <button className={overlay ? 'on' : ''} onClick={() => setOverlay((v) => !v)}>
                {t("Второй слой")}
              </button>
              <button className={walk ? 'on' : ''} onClick={() => setWalk((v) => !v)}>
                {t("Ходьба")}
              </button>
            </div>
          </div>
          <div className="skin-hint">{paintTool ? t("Рисуй прямо по модели · тяни фон или ПКМ — вращать · колесо — ближе · двойной клик — сброс") : t("Тяни — вращать · колесо — ближе · двойной клик — сброс")}</div>
        </section>

        {/* инструменты */}
        <section className="skin-tools">
          <div className="skin-block">
            <span className="label">{t("Генератор")}</span>
            <button className="skin-random" onClick={doRandom}>
              <span className="dice">⚄</span>
              <span>
                <b>{t("Случайный скин")}</b>
                <small>{t("Лицо, причёска, одежда — каждый раз новый")}</small>
              </span>
            </button>
          </div>

          <div className="skin-block">
            <span className="label">{t("Инструменты")}</span>
            <div className="skin-toolrow">
              {TOOLS.map(([id, name, key]) => (
                <button key={id} className={tool === id ? 'on' : ''} onClick={() => setTool(id)} title={`${name} (${key})`}>
                  {name}
                </button>
              ))}
            </div>
            <div className="skin-toolrow">
              <div className="seg">
                <button className={layer === 'base' ? 'on' : ''} onClick={() => setLayer('base')}>
                  {t("Основной слой")}
                </button>
                <button
                  className={layer === 'overlay' ? 'on' : ''}
                  onClick={() => {
                    setLayer('overlay')
                    setOverlay(true)
                  }}
                >
                  {t("Второй слой")}
                </button>
              </div>
              <button className={`chip ${mirror ? 'on' : ''}`} onClick={() => setMirror((v) => !v)} title="M">
                {t("Симметрия")}
              </button>
            </div>
            <div className="skin-undo">
              <button className="btn" onClick={undo}>
                {t("↶ Отменить")}
              </button>
              <button className="btn" onClick={redo}>
                {t("↷ Вернуть")}
              </button>
            </div>
          </div>

          <div className="skin-block">
            <span className="label">{t("Цвет")}</span>
            <div className="skin-colors">
              <label className="skin-color-main" style={{ background: color }}>
                <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
              </label>
              <div className="skin-swatches">
                {[...recent, ...SWATCHES.filter((s) => !recent.includes(s))].slice(0, 16).map((s) => (
                  <button key={s} style={{ background: s }} className={s === color ? 'on' : ''} onClick={() => setColor(s)} />
                ))}
              </div>
            </div>
          </div>

          <div className="skin-block">
            <div className="skin-block-head">
              <span className="label">{t("Детали")}</span>
              <label className="skin-own">
                <input type="checkbox" checked={detailOwn} onChange={(e) => setDetailOwn(e.target.checked)} />{' '}{t("моим цветом")}
              </label>
            </div>
            <div className="skin-details">
              {DETAILS.map((d) => (
                <button key={d.id} className={isWorn(d.id) ? 'on' : ''} onClick={() => doDetail(d)} title={isWorn(d.id) ? t("Нажми ещё раз — снять") : t("Надеть")}>
                  <i style={{ background: detailOwn ? color : d.color }} />
                  {d.label}
                </button>
              ))}
              <button className="ghost" onClick={doClearOverlay}>
                {t("Снять всё")}
              </button>
            </div>
          </div>

          <div className="skin-block">
            <div className="skin-block-head">
              <span className="label">{t("Плащ")}</span>
              <button className={`skin-switch ${capeOn ? 'on' : ''}`} onClick={toggleCape} aria-label={t("Плащ")}>
                <i />
              </button>
            </div>
            <button className="skin-random small" onClick={doRandomCape}>
              <span className="dice">⚄</span>
              <span>
                <b>{t("Случайный плащ")}</b>
                <small>{t("Виден всем на сервере, развевается и красит элитры")}</small>
              </span>
            </button>
            <div className="skin-details">
              {CAPE_DESIGNS.map((d) => (
                <button key={d.id} onClick={() => doCape(d.id)}>
                  {d.label}
                </button>
              ))}
            </div>
            <div className="skin-cape-row">
              <span className="muted">{t("Второй цвет узора")}</span>
              <label className="skin-color-mini" style={{ background: color2 }}>
                <input type="color" value={color2} onChange={(e) => setColor2(e.target.value)} />
              </label>
              <button className="btn" onClick={() => capeFileRef.current.click()}>
                {t("Загрузить PNG")}
              </button>
              <input ref={capeFileRef} type="file" accept="image/png" hidden onChange={onCapeFile} />
            </div>
            {capeOn && (
              <canvas
                ref={capeFlat}
                className="skin-flat cape"
                width={CAPE_W * SCALE}
                height={CAPE_H * SCALE}
                onPointerDown={(e) => {
                  const r = e.currentTarget.getBoundingClientRect()
                  const p = [Math.floor(((e.clientX - r.left) / r.width) * CAPE_W), Math.floor(((e.clientY - r.top) / r.height) * CAPE_H)]
                  if (!capeRect(p[0], p[1])) return
                  flatDown.current = 'cape'
                  e.currentTarget.setPointerCapture(e.pointerId)
                  apply(p[0], p[1], 'start', 'cape')
                }}
                onPointerMove={(e) => {
                  if (flatDown.current !== 'cape') return
                  const r = e.currentTarget.getBoundingClientRect()
                  const p = [Math.floor(((e.clientX - r.left) / r.width) * CAPE_W), Math.floor(((e.clientY - r.top) / r.height) * CAPE_H)]
                  if (capeRect(p[0], p[1])) apply(p[0], p[1], 'move', 'cape')
                }}
                onPointerUp={() => {
                  flatDown.current = false
                  apply(0, 0, 'end', 'cape')
                }}
              />
            )}
          </div>

          <div className="skin-block">
            <span className="label">{t("Развёртка")}</span>
            <canvas
              ref={flat}
              className="skin-flat"
              width={SIZE * SCALE}
              height={SIZE * SCALE}
              onPointerDown={(e) => {
                const p = flatPos(e)
                if (!flatValid(p)) return
                flatDown.current = true
                e.currentTarget.setPointerCapture(e.pointerId)
                apply(p[0], p[1], 'start')
              }}
              onPointerMove={(e) => {
                if (!flatDown.current) return
                const p = flatPos(e)
                if (flatValid(p)) apply(p[0], p[1], 'move')
              }}
              onPointerUp={() => {
                flatDown.current = false
                apply(0, 0, 'end')
              }}
            />
          </div>
        </section>
      </div>
    </div>
  )
}
