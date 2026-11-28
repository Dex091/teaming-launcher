import { t } from '../../../shared/i18n/index.js'
// Разметка скина Minecraft 64×64. Каждая часть — «коробка» w×h×d с началом развёртки (u, v).
// Развёртка коробки: верх (u+d, v), низ (u+d+w, v), право (u, v+d), перед (u+d, v+d),
// лево (u+d+w, v+d), зад (u+2d+w, v+d).

export const SIZE = 64

export function parts(slim) {
  const aw = slim ? 3 : 4
  return [
    // name, base uv, overlay uv, размеры, положение центра в модели (пиксели), подпись
    { id: 'head', label: t("Голова"), w: 8, h: 8, d: 8, uv: [0, 0], ov: [32, 0], pos: [0, 28, 0] },
    { id: 'body', label: t("Тело"), w: 8, h: 12, d: 4, uv: [16, 16], ov: [16, 32], pos: [0, 18, 0] },
    { id: 'rarm', label: t("Правая рука"), w: aw, h: 12, d: 4, uv: [40, 16], ov: [40, 32], pos: [-(4 + aw / 2), 18, 0] },
    { id: 'larm', label: t("Левая рука"), w: aw, h: 12, d: 4, uv: [32, 48], ov: [48, 48], pos: [4 + aw / 2, 18, 0] },
    { id: 'rleg', label: t("Правая нога"), w: 4, h: 12, d: 4, uv: [0, 16], ov: [0, 32], pos: [-2, 6, 0] },
    { id: 'lleg', label: t("Левая нога"), w: 4, h: 12, d: 4, uv: [16, 48], ov: [0, 48], pos: [2, 6, 0] }
  ]
}

/** Прямоугольники граней коробки в текстуре: {top,bottom,right,front,left,back} → [x,y,w,h]. */
export function faces([u, v], w, h, d) {
  return {
    top: [u + d, v, w, d],
    bottom: [u + d + w, v, w, d],
    right: [u, v + d, d, h],
    front: [u + d, v + d, w, h],
    left: [u + d + w, v + d, d, h],
    back: [u + 2 * d + w, v + d, w, h]
  }
}

/** Старый скин 64×32 → 64×64: левые рука и нога — зеркальные копии правых. */
export function upgradeLegacy(img) {
  const c = document.createElement('canvas')
  c.width = c.height = SIZE
  const x = c.getContext('2d')
  x.imageSmoothingEnabled = false
  x.drawImage(img, 0, 0)
  const copy = (sx, sy, w, h, dx, dy) => {
    x.save()
    x.translate(dx + w, dy)
    x.scale(-1, 1)
    x.drawImage(c, sx, sy, w, h, 0, 0, w, h)
    x.restore()
  }
  for (const [from, to] of [
    [[0, 16], [16, 48]],
    [[40, 16], [32, 48]]
  ]) {
    const f = faces(from, 4, 12, 4)
    const t = faces(to, 4, 12, 4)
    copy(...f.top, t.top[0], t.top[1])
    copy(...f.bottom, t.bottom[0], t.bottom[1])
    copy(...f.front, t.front[0], t.front[1])
    copy(...f.back, t.back[0], t.back[1])
    copy(...f.right, t.left[0], t.left[1])
    copy(...f.left, t.right[0], t.right[1])
  }
  return c
}

/** Зеркальный пиксель (левая ↔ правая сторона персонажа) — для режима «Симметрия». */
export function mirrorPixel(px, py, slim) {
  for (const p of parts(slim)) {
    for (const layer of ['uv', 'ov']) {
      const f = faces(p[layer], p.w, p.h, p.d)
      for (const [name, [x, y, w, h]] of Object.entries(f)) {
        if (px < x || py < y || px >= x + w || py >= y + h) continue
        const lx = px - x
        const ly = py - y
        const twin = { rarm: 'larm', larm: 'rarm', rleg: 'lleg', lleg: 'rleg' }[p.id]
        const sideTwin = { right: 'left', left: 'right' }[name] || name
        if (!twin) {
          // голова/тело: зеркалим внутри той же части
          const tf = f[sideTwin]
          return [tf[0] + (w - 1 - lx), tf[1] + ly]
        }
        const q = parts(slim).find((z) => z.id === twin)
        const tf = faces(q[layer], q.w, q.h, q.d)[sideTwin]
        return [tf[0] + (tf[2] - 1 - Math.min(lx, tf[2] - 1)), tf[1] + ly]
      }
    }
  }
  return null
}
