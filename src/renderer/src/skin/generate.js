import { SIZE, parts, faces } from './uv.js'
import { t } from '../../../shared/i18n/index.js'

// ─── цвет ───
const hex = (c) => '#' + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')
export const parseHex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const shade = (c, k) => c.map((v) => v * k)
const pick = (a) => a[Math.floor(Math.random() * a.length)]
const jitter = (c, n = 10) => {
  const d = (Math.random() - 0.5) * n
  return c.map((v) => v + d)
}

const SKIN = [[255, 220, 190], [240, 195, 160], [222, 170, 130], [198, 140, 100], [160, 105, 70], [120, 78, 52], [90, 58, 40]]
const HAIR = [[30, 22, 18], [60, 40, 25], [100, 65, 35], [150, 100, 50], [215, 180, 110], [235, 220, 180], [170, 60, 30], [240, 240, 245], [255, 90, 140], [90, 120, 255], [120, 230, 180]]
const EYES = [[50, 90, 200], [40, 140, 70], [90, 60, 40], [30, 30, 30], [140, 80, 200], [0, 170, 190]]
const CLOTH = [[255, 106, 61], [107, 77, 255], [255, 77, 160], [40, 40, 52], [235, 235, 240], [60, 160, 255], [60, 190, 120], [250, 200, 60], [150, 30, 50], [30, 70, 60], [120, 90, 70], [20, 20, 25]]

// ─── рисование ───
export function blank() {
  const c = document.createElement('canvas')
  c.width = c.height = SIZE
  return c
}

function px(x, X, Y, col) {
  x.fillStyle = hex(col)
  x.fillRect(X, Y, 1, 1)
}

/** Залить грань с лёгким шумом и затемнением к низу — так скин выглядит «живым», а не плоским. */
function fillFace(x, [fx, fy, w, h], col, { noise = 8, grad = 0.12 } = {}) {
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) px(x, fx + i, fy + j, jitter(shade(col, 1 - (grad * j) / Math.max(1, h - 1)), noise))
}

const P = (slim) => Object.fromEntries(parts(slim).map((p) => [p.id, p]))
const F = (p, layer = 'uv') => faces(p[layer], p.w, p.h, p.d)

/** Строки [from,to) по всем боковым граням части (перед/право/лево/зад). */
function band(x, p, from, to, col, layer = 'uv', opt) {
  const f = F(p, layer)
  for (const k of ['front', 'right', 'left', 'back']) {
    const [fx, fy, w] = f[k]
    fillFace(x, [fx, fy + from, w, to - from], col, opt)
  }
}

// ─── случайный скин ───
export function randomSkin(slim = Math.random() < 0.4) {
  const c = blank()
  const x = c.getContext('2d')
  const p = P(slim)
  const skin = pick(SKIN)
  const hair = pick(HAIR)
  const eye = pick(EYES)
  let shirt = pick(CLOTH)
  let pants = pick(CLOTH.filter((q) => q !== shirt))
  const shoes = pick([[30, 30, 35], [235, 235, 240], [120, 80, 50], pick(CLOTH)])

  // кожа везде, потом одежда поверх
  for (const part of Object.values(p)) for (const r of Object.values(F(part))) fillFace(x, r, skin, { noise: 6, grad: 0.08 })

  // голова: волосы
  const h = F(p.head)
  const style = pick(['short', 'short', 'long', 'fringe', 'bald', 'mohawk'])
  if (style !== 'bald') {
    fillFace(x, h.top, hair)
    if (style === 'mohawk') {
      fillFace(x, h.top, skin, { noise: 6 })
      fillFace(x, [h.top[0] + 3, h.top[1], 2, 8], hair)
      fillFace(x, [h.front[0] + 3, h.front[1], 2, 1], hair)
      fillFace(x, [h.back[0] + 3, h.back[1], 2, 3], hair)
    } else {
      const sideRows = style === 'long' ? 7 : 3
      fillFace(x, [h.back[0], h.back[1], 8, style === 'long' ? 8 : 5], hair)
      fillFace(x, [h.right[0], h.right[1], 8, sideRows], hair)
      fillFace(x, [h.left[0], h.left[1], 8, sideRows], hair)
      fillFace(x, [h.front[0], h.front[1], 8, style === 'fringe' ? 3 : 2], hair)
      if (style === 'fringe') fillFace(x, [h.front[0] + 5, h.front[1] + 3, 3, 1], hair)
      if (style === 'long') {
        fillFace(x, [h.front[0], h.front[1] + 2, 1, 6], hair)
        fillFace(x, [h.front[0] + 7, h.front[1] + 2, 1, 6], hair)
      }
    }
  }
  // лицо
  const [fx, fy] = h.front
  const brow = shade(hair, 0.85)
  if (Math.random() < 0.6) {
    px(x, fx + 1, fy + 3, brow)
    px(x, fx + 2, fy + 3, brow)
    px(x, fx + 5, fy + 3, brow)
    px(x, fx + 6, fy + 3, brow)
  }
  px(x, fx + 1, fy + 4, [245, 245, 250])
  px(x, fx + 2, fy + 4, eye)
  px(x, fx + 5, fy + 4, eye)
  px(x, fx + 6, fy + 4, [245, 245, 250])
  px(x, fx + 3, fy + 5, shade(skin, 0.86))
  px(x, fx + 4, fy + 5, shade(skin, 0.86))
  const mouth = shade(skin, 0.62)
  px(x, fx + 3, fy + 6, mouth)
  px(x, fx + 4, fy + 6, mouth)
  if (Math.random() < 0.5) {
    px(x, fx + 2, fy + 6, mouth)
    px(x, fx + 5, fy + 6, mouth)
  }

  // тело: одежда
  const outfit = pick(['tee', 'tee', 'stripes', 'twotone', 'hoodie', 'suit'])
  if (outfit === 'suit') {
    shirt = pick([[25, 25, 32], [40, 40, 60], [70, 20, 30]])
    pants = shirt
  }
  fillFace(x, F(p.body).top, shirt)
  fillFace(x, F(p.body).bottom, pants)
  band(x, p.body, 0, 12, shirt)
  const b = F(p.body)
  if (outfit === 'stripes') {
    const s2 = pick(CLOTH.filter((q) => q !== shirt))
    for (const k of ['front', 'right', 'left', 'back']) for (let r = 1; r < 12; r += 3) fillFace(x, [b[k][0], b[k][1] + r, b[k][2], 1], s2, { grad: 0 })
  }
  if (outfit === 'twotone') band(x, p.body, 6, 12, pick(CLOTH.filter((q) => q !== shirt)))
  if (outfit === 'suit') {
    fillFace(x, [b.front[0] + 3, b.front[1], 2, 8], [240, 240, 245], { grad: 0.05 })
    fillFace(x, [b.front[0] + 3, b.front[1] + 1, 2, 5], pick([[200, 30, 40], [30, 60, 150], [20, 20, 20]]), { grad: 0 })
  } else {
    // вырез у шеи
    px(x, b.front[0] + 3, b.front[1], skin)
    px(x, b.front[0] + 4, b.front[1], skin)
  }
  band(x, p.body, 11, 12, pants) // ремень/пояс в цвет штанов
  if (Math.random() < 0.5) {
    const belt = pick([[40, 30, 25], [20, 20, 20]])
    fillFace(x, [b.front[0], b.front[1] + 10, 8, 1], belt, { grad: 0 })
  }

  // руки: рукава
  const long = outfit === 'hoodie' || outfit === 'suit' || Math.random() < 0.35
  for (const arm of [p.rarm, p.larm]) {
    fillFace(x, F(arm).top, shirt)
    band(x, arm, 0, long ? 11 : 4, shirt)
  }
  // ноги: штаны и обувь
  for (const leg of [p.rleg, p.lleg]) {
    fillFace(x, F(leg).top, pants)
    band(x, leg, 0, 9, pants)
    band(x, leg, 9, 12, shoes, 'uv', { grad: 0.2 })
    fillFace(x, F(leg).bottom, shoes)
  }

  // худи: капюшон и карман на верхнем слое
  if (outfit === 'hoodie') {
    const j = F(p.body, 'ov')
    band(x, p.body, 0, 2, shade(shirt, 0.85), 'ov')
    fillFace(x, [j.front[0] + 2, j.front[1] + 7, 4, 3], shade(shirt, 0.8), { grad: 0 })
  }
  return { canvas: c, slim }
}

// ─── детали (рисуются поверх, в основном на втором слое) ───
export const DETAILS = [
  { id: 'glasses', label: t("Очки"), color: '#14141a' },
  { id: 'sunglasses', label: t("Тёмные очки"), color: '#0d0d12' },
  { id: 'cap', label: t("Кепка"), color: '#ff6a3d' },
  { id: 'crown', label: t("Корона"), color: '#ffc93c' },
  { id: 'headphones', label: t("Наушники"), color: '#6b4dff' },
  { id: 'beard', label: t("Борода"), color: '#4a3020' },
  { id: 'mask', label: t("Маска"), color: '#2a2a33' },
  { id: 'scarf', label: t("Шарф"), color: '#e0304f' },
  { id: 'backpack', label: t("Рюкзак"), color: '#7a5034' },
  { id: 'gloves', label: t("Перчатки"), color: '#1d1d24' }
]

export function addDetail(canvas, id, color, slim) {
  const x = canvas.getContext('2d')
  const p = P(slim)
  const col = parseHex(color)
  const ho = F(p.head, 'ov')
  const hb = F(p.head)
  const [fx, fy] = ho.front
  switch (id) {
    case 'glasses':
      for (const X of [0, 1, 2, 5, 6, 7]) px(x, fx + X, fy + 3, col)
      px(x, fx + 0, fy + 4, col)
      px(x, fx + 3, fy + 4, col)
      px(x, fx + 4, fy + 4, col)
      px(x, fx + 7, fy + 4, col)
      for (const X of [0, 1, 2, 5, 6, 7]) px(x, fx + X, fy + 5, col)
      px(x, ho.right[0] + 7, ho.right[1] + 3, col)
      px(x, ho.left[0], ho.left[1] + 3, col)
      break
    case 'sunglasses':
      for (const X of [0, 1, 2, 3, 4, 5, 6, 7]) px(x, fx + X, fy + 3, col)
      for (const X of [1, 2, 5, 6]) px(x, fx + X, fy + 4, shade(col, 1.6))
      px(x, fx + 0, fy + 4, col)
      px(x, fx + 3, fy + 4, col)
      px(x, fx + 4, fy + 4, col)
      px(x, fx + 7, fy + 4, col)
      for (let i = 0; i < 8; i++) px(x, ho.right[0] + i, ho.right[1] + 3, col), px(x, ho.left[0] + i, ho.left[1] + 3, col)
      break
    case 'cap':
      fillFace(x, ho.top, col)
      for (const k of ['front', 'right', 'left', 'back']) fillFace(x, [ho[k][0], ho[k][1], 8, 2], col, { grad: 0.1 })
      fillFace(x, [fx, fy + 2, 8, 1], shade(col, 0.7), { grad: 0 }) // козырёк
      px(x, ho.top[0] + 3, ho.top[1] + 3, shade(col, 1.25))
      break
    case 'crown': {
      for (const k of ['front', 'right', 'left', 'back']) {
        fillFace(x, [ho[k][0], ho[k][1] + 1, 8, 1], col, { grad: 0, noise: 4 })
        for (let i = 0; i < 8; i += 2) px(x, ho[k][0] + i, ho[k][1], shade(col, 1.1))
      }
      px(x, fx + 3, fy + 1, [230, 40, 60])
      px(x, fx + 4, fy + 1, [60, 120, 255])
      break
    }
    case 'headphones': {
      // дужка через макушку от уха к уху (на верхней грани это строки 3–4 по всей ширине)
      const dark = shade(col, 0.7)
      for (let i = 0; i < 8; i++) {
        px(x, ho.top[0] + i, ho.top[1] + 3, col)
        px(x, ho.top[0] + i, ho.top[1] + 4, shade(col, 0.85))
      }
      for (const s of [ho.right, ho.left]) {
        // дужка спускается по боку к чашке
        for (let j = 0; j < 2; j++) px(x, s[0] + 3, s[1] + j, col), px(x, s[0] + 4, s[1] + j, shade(col, 0.85))
        // чашка 6×5 с тёмной окантовкой и мягкой подушкой в центре
        for (let j = 2; j < 7; j++)
          for (let i = 1; i < 7; i++) {
            const edge = j === 2 || j === 6 || i === 1 || i === 6
            px(x, s[0] + i, s[1] + j, edge ? dark : col)
          }
        for (let j = 3; j < 6; j++) for (let i = 2; i < 6; i++) px(x, s[0] + i, s[1] + j, shade(col, (i + j) % 2 ? 1.12 : 1.02))
      }
      break
    }
    case 'beard': {
      const [bx, by] = hb.front
      for (let j = 5; j < 8; j++) for (let i = 1; i < 7; i++) if (!(j === 6 && (i === 3 || i === 4))) px(x, bx + i, by + j, jitter(col, 12))
      px(x, bx + 2, by + 5, col)
      px(x, bx + 5, by + 5, col)
      for (const s of [hb.right, hb.left]) for (let j = 5; j < 8; j++) for (let i = 0; i < 8; i++) if ((s === hb.right ? i > 4 : i < 3)) px(x, s[0] + i, s[1] + j, jitter(col, 12))
      fillFace(x, hb.bottom, col)
      break
    }
    case 'mask':
      for (let j = 5; j < 8; j++) for (let i = 0; i < 8; i++) px(x, fx + i, fy + j, jitter(col, 8))
      for (const s of [ho.right, ho.left]) for (let i = 0; i < 8; i++) px(x, s[0] + i, s[1] + 5, col)
      break
    case 'scarf': {
      const j = F(p.body, 'ov')
      for (const k of ['front', 'right', 'left', 'back']) fillFace(x, [j[k][0], j[k][1], j[k][2], 2], col, { grad: 0.15 })
      fillFace(x, [j.front[0] + 5, j.front[1] + 2, 2, 5], col, { grad: 0.25 })
      for (let i = 0; i < 8; i += 2) px(x, j.front[0] + i, j.front[1] + 1, shade(col, 0.75))
      break
    }
    case 'backpack': {
      const j = F(p.body, 'ov')
      const dark = shade(col, 0.62)
      const strap = shade(col, 0.5)
      const buckle = [210, 210, 220]
      // сумка на спине: 6×10 с окантовкой, клапаном и карманом
      const [bx, by] = j.back
      for (let r = 1; r < 11; r++)
        for (let c = 1; c < 7; c++) {
          const edge = r === 1 || r === 10 || c === 1 || c === 6
          px(x, bx + c, by + r, edge ? dark : jitter(shade(col, 1 - (r - 1) * 0.02), 6))
        }
      for (let c = 1; c < 7; c++) px(x, bx + c, by + 3, dark) // нижний край клапана
      for (let c = 2; c < 6; c++) px(x, bx + c, by + 2, shade(col, 1.12))
      px(x, bx + 3, by + 3, buckle)
      px(x, bx + 4, by + 3, buckle)
      for (let r = 6; r < 10; r++) for (let c = 2; c < 6; c++) px(x, bx + c, by + r, r === 6 ? dark : shade(col, 0.88)) // карман
      // лямки: со спины через плечи (верх тела) на грудь
      for (const c of [1, 6]) {
        px(x, bx + c, by, strap)
        for (let d = 0; d < 4; d++) px(x, j.top[0] + c, j.top[1] + d, strap)
        for (let r = 0; r < 9; r++) px(x, j.front[0] + c, j.front[1] + r, strap)
        px(x, j.front[0] + c, j.front[1] + 5, buckle)
      }
      break
    }
    case 'gloves':
      for (const arm of [p.rarm, p.larm]) {
        band(x, arm, 9, 12, col, 'ov', { grad: 0.15 })
        fillFace(x, F(arm, 'ov').bottom, col)
      }
      break
  }
}

/** Убрать всё со второго слоя (шапки, очки, куртки…). */
export function clearOverlay(canvas, slim) {
  const x = canvas.getContext('2d')
  for (const p of parts(slim)) for (const r of Object.values(faces(p.ov, p.w, p.h, p.d))) x.clearRect(...r)
}

// ─── плащи (текстура 64×32, как у настоящих плащей Minecraft) ───
export const CAPE_W = 64
export const CAPE_H = 32
// плащ: коробка 10×16×1 от (0,0); элитры берут ту же текстуру от (22,0): коробка 10×20×2
export const capeFaces = () => faces([0, 0], 10, 16, 1)
const elytraFaces = () => faces([22, 0], 10, 20, 2)

export function blankCape() {
  const c = document.createElement('canvas')
  c.width = CAPE_W
  c.height = CAPE_H
  return c
}

/** Залить плащ и элитры узором fn(u, v) → [r,g,b] (u, v от 0 до 1 по лицевой стороне). */
function paintCape(canvas, fn) {
  const x = canvas.getContext('2d')
  x.clearRect(0, 0, CAPE_W, CAPE_H)
  const face = ([fx, fy, w, h], k = 1, flip = false) => {
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const u = w > 1 ? (flip ? w - 1 - i : i) / (w - 1) : 0.5
        const v = h > 1 ? j / (h - 1) : 0.5
        px(x, fx + i, fy + j, shade(fn(u, v), k))
      }
  }
  const c = capeFaces()
  face(c.front) // внешняя сторона — её видят все
  face(c.back, 0.78, true) // изнанка, к спине
  face(c.top, 0.85)
  face(c.bottom, 0.6)
  face(c.right, 0.7)
  face(c.left, 0.7)
  const e = elytraFaces()
  face(e.front)
  face(e.back, 0.8, true)
  face(e.top, 0.85)
  face(e.bottom, 0.6)
  face(e.right, 0.7)
  face(e.left, 0.7)
}

/** Пиксель на лицевой стороне плаща (для логотипа и мелких деталей). */
const capePx = (canvas, i, j, col) => {
  const [fx, fy] = capeFaces().front
  px(canvas.getContext('2d'), fx + i, fy + j, col)
}

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)
const grad = (stops, t) => {
  t = Math.max(0, Math.min(1, t))
  const n = stops.length - 1
  const k = Math.min(n - 1, Math.floor(t * n))
  return mix(stops[k], stops[k + 1], t * n - k)
}

export const CAPE_DESIGNS = [
  { id: 'teaming', label: 'Teaming' },
  { id: 'solid', label: t("Однотонный") },
  { id: 'stripes', label: t("Полосы") },
  { id: 'twotone', label: t("Два цвета") },
  { id: 'night', label: t("Звёздная ночь") },
  { id: 'flame', label: t("Пламя") }
]

/** Нарисовать плащ по образцу. c1, c2 — основной и второй цвет (#rrggbb). */
export function drawCape(canvas, design, c1 = '#ff6a3d', c2 = '#6b4dff') {
  const a = parseHex(c1)
  const b = parseHex(c2)
  const noise = (col, n = 8) => jitter(col, n)
  switch (design) {
    case 'teaming': {
      const stops = [[255, 122, 69], [255, 90, 122], [180, 92, 255]]
      paintCape(canvas, (u, v) => noise(grad(stops, v * 0.85 + u * 0.15), 6))
      // буква «T» и оранжевая точка, как в логотипе
      for (let i = 2; i <= 7; i++) capePx(canvas, i, 3, [250, 248, 255]), capePx(canvas, i, 4, [235, 232, 245])
      for (let j = 5; j <= 11; j++) capePx(canvas, 4, j, [250, 248, 255]), capePx(canvas, 5, j, [235, 232, 245])
      capePx(canvas, 7, 11, [255, 170, 90])
      break
    }
    case 'solid':
      paintCape(canvas, (u, v) => noise(shade(a, u < 0.06 || u > 0.94 || v > 0.97 ? 0.7 : 1 - v * 0.12), 7))
      break
    case 'stripes':
      paintCape(canvas, (u, v) => noise(Math.floor(v * 16) % 4 < 2 ? a : b, 6))
      break
    case 'twotone':
      paintCape(canvas, (u, v) => noise(v + u * 0.35 < 0.62 ? a : b, 6))
      break
    case 'night': {
      paintCape(canvas, (u, v) => noise(grad([[18, 20, 52], [34, 26, 80], [70, 40, 120]], v), 5))
      for (let k = 0; k < 14; k++) capePx(canvas, Math.floor(Math.random() * 10), Math.floor(Math.random() * 16), Math.random() < 0.3 ? [255, 230, 140] : [240, 240, 255])
      break
    }
    case 'flame':
      paintCape(canvas, (u, v) => noise(grad([[60, 10, 10], [200, 30, 20], [255, 120, 20], [255, 220, 80]], v + Math.sin(u * 9) * 0.08), 14))
      break
  }
}

/** Случайный плащ: узор и цвета наугад. */
export function randomCape(canvas) {
  const d = pick(CAPE_DESIGNS).id
  const c1 = hex(pick(CLOTH))
  const c2 = hex(pick(CLOTH.filter((q) => hex(q) !== c1)))
  drawCape(canvas, d, c1, c2)
  return d
}
