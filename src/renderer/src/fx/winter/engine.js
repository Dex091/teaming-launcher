/*
 * Мини-движок зимней сцены: пиксельные спрайты, «кости» (части тела вращаются вокруг шарниров),
 * частицы (снежные брызги, искры), плавные кривые движения.
 *
 * Единицы: персонаж рисуется в «пикселях спрайта»; снаружи масштаб P экранных пикселей на пиксель спрайта.
 * Спрайты заранее рисуются крупно (K точек на пиксель) и потом уменьшаются со сглаживанием —
 * внутри пиксели чёткие, а края при повороте не «лесенкой».
 */
const K = 8

/** Спрайт из строк: каждый символ — цвет из палитры, точка — прозрачно. */
export function sprite(rows, pal) {
  const h = rows.length
  const w = Math.max(...rows.map((r) => r.length))
  const c = document.createElement('canvas')
  c.width = w * K
  c.height = h * K
  const x = c.getContext('2d')
  rows.forEach((r, j) => {
    for (let i = 0; i < r.length; i++) {
      const col = pal[r[i]]
      if (!col) continue
      x.fillStyle = col
      x.fillRect(i * K, j * K, K, K)
    }
  })
  return { img: c, w, h }
}

/** Нарисовать спрайт так, чтобы точка (px, py) спрайта оказалась в текущем начале координат. */
export function put(ctx, s, px, py, alpha = 1) {
  if (alpha !== 1) ctx.globalAlpha *= alpha
  ctx.drawImage(s.img, -px, -py, s.w, s.h)
  if (alpha !== 1) ctx.globalAlpha /= alpha
}

/** Шарнир: сдвиг к точке крепления, поворот, дальше — дочерние части. */
export function joint(ctx, x, y, rot, fn, sx = 1, sy = 1) {
  ctx.save()
  ctx.translate(x, y)
  if (rot) ctx.rotate(rot)
  if (sx !== 1 || sy !== 1) ctx.scale(sx, sy)
  fn()
  ctx.restore()
}

// ─── плавность ───
export const clamp01 = (v) => Math.max(0, Math.min(1, v))
export const lerp = (a, b, t) => a + (b - a) * t
export const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2)
export const easeOut = (t) => 1 - Math.pow(1 - t, 3)
export const easeIn = (t) => t * t * t
/** Доля прохождения отрезка [a, b] временем t (0..1). */
export const seg = (t, a, b) => clamp01((t - a) / (b - a))
/** Пружинка: значение догоняет цель с запаздыванием (для ушей, хвостов — «вторичное движение»). */
export function spring(state, key, target, dt, k = 18, damp = 0.72) {
  const v = (state[key + 'V'] || 0) * Math.pow(damp, dt * 60) + (target - (state[key] ?? target)) * k * dt
  state[key + 'V'] = v
  state[key] = (state[key] ?? target) + v * dt * 10
  return state[key]
}

/** Сплайн Катмулла — Рома через точки: плавная траектория полёта. */
export function catmull(pts, t) {
  const n = pts.length - 1
  const f = clamp01(t) * n
  const i = Math.min(n - 1, Math.floor(f))
  const u = f - i
  const p0 = pts[Math.max(0, i - 1)]
  const p1 = pts[i]
  const p2 = pts[i + 1]
  const p3 = pts[Math.min(n, i + 2)]
  const c = (a, b, c2, d) => 0.5 * (2 * b + (-a + c2) * u + (2 * a - 5 * b + 4 * c2 - d) * u * u + (-a + 3 * b - 3 * c2 + d) * u * u * u)
  return [c(p0[0], p1[0], p2[0], p3[0]), c(p0[1], p1[1], p2[1], p3[1])]
}

// ─── частицы ───
export class Particles {
  constructor() {
    this.list = []
  }
  add(p) {
    this.list.push({ vx: 0, vy: 0, g: 0, life: 1, age: 0, size: 3, color: '#fff', drag: 0, shape: 'square', ...p })
  }
  /** Снежные брызги: разлёт во все стороны с силой тяжести. */
  splash(x, y, n = 14, power = 1, colors = ['#ffffff', '#eaf4ff', '#d6e6f5']) {
    for (let i = 0; i < n; i++) {
      const a = -Math.PI * (0.1 + Math.random() * 0.8)
      const v = (60 + Math.random() * 140) * power
      this.add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 520, life: 0.5 + Math.random() * 0.6, size: 2 + Math.random() * 3 * power, color: colors[i % colors.length], ground: y + 1 })
    }
  }
  /** Искры: мерцающие крестики, медленно оседают. */
  sparkle(x, y, colors = ['#fff6c8', '#ffd86b', '#ffffff', '#bfefff']) {
    this.add({ x, y, vx: (Math.random() - 0.5) * 30, vy: 10 + Math.random() * 25, g: 8, life: 0.8 + Math.random() * 0.9, size: 2 + Math.random() * 3, color: colors[(Math.random() * colors.length) | 0], shape: 'star', drag: 1.2 })
  }
  update(dt) {
    for (const p of this.list) {
      p.age += dt
      p.vy += p.g * dt
      if (p.drag) {
        p.vx *= Math.exp(-p.drag * dt)
        p.vy *= Math.exp(-p.drag * dt)
      }
      p.x += p.vx * dt
      p.y += p.vy * dt
      if (p.ground !== undefined && p.y > p.ground) {
        p.y = p.ground
        p.vy *= -0.25
        p.vx *= 0.5
      }
    }
    this.list = this.list.filter((p) => p.age < p.life)
  }
  draw(ctx) {
    for (const p of this.list) {
      const k = 1 - p.age / p.life
      ctx.globalAlpha = Math.min(1, k * 1.6)
      ctx.fillStyle = p.color
      const s = p.size * (p.shape === 'star' ? 0.6 + 0.4 * Math.sin(p.age * 18) : 1)
      if (p.shape === 'star') {
        ctx.fillRect(p.x - s, p.y - s / 4, s * 2, s / 2)
        ctx.fillRect(p.x - s / 4, p.y - s, s / 2, s * 2)
      } else ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s)
    }
    ctx.globalAlpha = 1
  }
}
