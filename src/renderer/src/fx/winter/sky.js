import { sprite, put, joint, seg, lerp, easeInOut, easeOut, easeIn, spring, catmull } from './engine.js'

// полярная сова
const OWL = { W: '#ffffff', w: '#eceff3', s: '#c4ccd6', b: '#6b7380', y: '#ffd23c', k: '#111114', o: '#e0a030', d: '#a9b3c0' }
let S
const sprites = () =>
  (S ||= {
    head: sprite(['w......w', 'wwwwwwww', 'wyywwyyw', 'wykwwkyw', 'wwwoowww'], OWL),
    headBlink: sprite(['w......w', 'wwwwwwww', 'wwwwwwww', 'wsswwssw', 'wwwoowww'], OWL),
    headBack: sprite(['w......w', 'wwwwwwww', 'wwbwwbww', 'wwwwwwww', 'wwwbwwww'], OWL),
    body: sprite(['.wwwwww.', 'wwbwwbww', 'wwwwwwww', 'wbwwwwbw', 'wwwbwwww', '.wwwwww.', '..o..o..'], OWL),
    wingFold: sprite(['dw', 'dw', 'dw', 'dw', '.d'], OWL),
    bodySide: sprite(['..wwww..', 'wwwwwwww', 'sbwwbwww', '.ssssss.'], OWL),
    headSide: sprite(['www.', 'wwyw', 'wwwo', 'sss.'], OWL),
    wing: sprite(['ddwwwww', 'dwwwwww', '.dwbwb.'], OWL)
  })

/**
 * Полярная сова прилетает и садится прямо на карточку сервера: складывает крылья, вертит головой,
 * поворачивает её задом наперёд (по-совиному), медленно моргает — и улетает.
 */
export function owl(scene) {
  const card = scene.card?.()
  let t = 0
  let done = !card
  const o = { x: 0, y: 0, mode: 'fly', wing: 0, pitch: 0, head: 0, face: 'front', sx: 1, sy: 1, dir: -1 }
  if (!card) return { done: true, update() {}, draw() {} }
  const land = [card.left + card.width * (0.66 + Math.random() * 0.12), card.top + 1]
  const from = [scene.W + 40, scene.H * 0.08]
  const FLY = 2.3
  let perchAt = 0
  let leaveFrom = null

  return {
    get done() {
      return done
    },
    update(dt) {
      t += dt
      if (o.mode === 'fly') {
        const u = Math.min(1, t / FLY)
        const e = easeOut(u)
        const mid = [lerp(from[0], land[0], 0.5), Math.min(from[1], land[1]) - 40]
        o.x = (1 - e) * (1 - e) * from[0] + 2 * (1 - e) * e * mid[0] + e * e * land[0]
        o.y = (1 - e) * (1 - e) * from[1] + 2 * (1 - e) * e * mid[1] + e * e * land[1]
        // машет крыльями, перед посадкой — тормозит раскрытыми крыльями
        o.wing = u < 0.75 ? Math.sin(t * 17) * 1.0 : -1.2 + Math.sin(t * 30) * 0.2
        o.pitch = u < 0.75 ? 0.08 : -0.35
        if (u >= 1) {
          o.mode = 'perch'
          perchAt = t
          scene.particles.splash(o.x, land[1], 8, 0.4)
        }
      } else if (o.mode === 'perch') {
        const tt = t - perchAt
        const land2 = Math.max(0, 1 - tt / 0.25)
        o.sx = 1 + 0.12 * land2
        o.sy = 1 - 0.14 * land2
        o.x = land[0]
        o.y = land[1]
        // голова: милые наклоны, моргание, поворот на 180°
        const tilt = tt < 0.7 ? 0 : tt < 1.3 ? 0.28 : tt < 1.9 ? -0.24 : 0
        o.head = spring(o, 'hd', tilt, dt, 24, 0.55)
        o.face = 'front'
        if ((tt > 2.2 && tt < 2.6) || (tt > 4.6 && tt < 4.75)) o.face = 'blink'
        // поворот головы назад: «сжимаем» по ширине — меняем лицо — «разжимаем»
        o.headSx = 1
        if (tt > 3.0 && tt < 4.1) {
          const a = seg(tt, 3.0, 3.2)
          const b = seg(tt, 3.9, 4.1)
          if (a < 1) {
            o.headSx = Math.max(0.05, Math.abs(Math.cos(Math.PI * a)))
            o.face = a > 0.5 ? 'back' : 'front'
          } else if (b > 0) {
            o.headSx = Math.max(0.05, Math.abs(Math.cos(Math.PI * b)))
            o.face = b > 0.5 ? 'front' : 'back'
          } else o.face = 'back'
        }
        // «у-ух»: дважды распушилась
        if (tt > 5.0 && tt < 5.6) {
          const k = Math.sin(((tt - 5.0) / 0.3) * Math.PI)
          o.sx = 1 + 0.08 * Math.max(0, k)
          o.sy = 1 + 0.05 * Math.max(0, k)
        }
        if (tt > 6.2) {
          o.mode = 'leave'
          leaveFrom = [o.x, o.y]
          o.leaveAt = t
        }
      } else {
        const u = (t - o.leaveAt) / 2.2
        o.x = leaveFrom[0] - easeIn(u) * (leaveFrom[0] + 80)
        o.y = leaveFrom[1] - Math.sin(u * Math.PI * 0.5) * scene.H * 0.35 + Math.sin(u * 9) * 6
        o.wing = Math.sin(t * 18) * 1.05
        o.pitch = -0.1
        if (u >= 1) done = true
      }
    },
    draw(ctx) {
      const s = sprites()
      const P = scene.P * 1.45
      ctx.save()
      ctx.translate(o.x, o.y)
      if (o.mode === 'perch') {
        ctx.scale(P * o.sx, P * o.sy)
        joint(ctx, -3.6, -6, 0.08, () => put(ctx, s.wingFold, 1, 0))
        joint(ctx, 3.6, -6, -0.08, () => joint(ctx, 0, 0, 0, () => put(ctx, s.wingFold, 1, 0), -1, 1))
        put(ctx, s.body, 4, 7)
        joint(ctx, 0, -6.4, o.head, () =>
          joint(ctx, 0, 0, 0, () => put(ctx, o.face === 'back' ? s.headBack : o.face === 'blink' ? s.headBlink : s.head, 4, 5), o.headSx ?? 1, 1)
        )
      } else {
        ctx.scale(P * o.dir, P)
        joint(ctx, 0, 0, o.pitch, () => {
          joint(ctx, -1, -3, o.wing * 0.8 + 0.3, () => put(ctx, s.wing, 0, 1, 0.8))
          put(ctx, s.bodySide, 4, 4)
          joint(ctx, 3.5, -2.5, 0, () => put(ctx, s.headSide, 0, 3))
          joint(ctx, -0.5, -3, o.wing, () => put(ctx, s.wing, 0, 1))
        })
      }
      ctx.restore()
    }
  }
}

const FIRE = [
  ['#ff4a5c', '#ffd0d6', '#ffffff'],
  ['#ffd05a', '#fff2c0', '#ffffff'],
  ['#4cc3ff', '#c8f0ff', '#ffffff'],
  ['#3ee08f', '#c8ffe2', '#ffffff'],
  ['#ff7ad9', '#ffd3f2', '#ffffff'],
  ['#b48cff', '#e6d9ff', '#ffffff']
]

/**
 * Фейерверк в стиле Minecraft: ракеты со шлейфом искр взлетают с нижней панели и рассыпаются
 * разноцветными квадратными искрами; у некоторых — второй хлопок «с треском».
 */
export function fireworks(scene) {
  const rockets = []
  const n = 4 + ((Math.random() * 3) | 0)
  for (let i = 0; i < n; i++)
    rockets.push({
      at: 0.2 + i * (0.45 + Math.random() * 0.5),
      x: scene.W * (0.12 + Math.random() * 0.76),
      y: scene.ground,
      vy: -(430 + Math.random() * 160),
      vx: (Math.random() - 0.5) * 60,
      pal: FIRE[(Math.random() * FIRE.length) | 0],
      crackle: Math.random() < 0.4,
      state: 'wait'
    })
  const flashes = []
  let t = 0
  let done = false
  const P = scene.particles
  return {
    get done() {
      return done
    },
    update(dt) {
      t += dt
      for (const r of rockets) {
        if (r.state === 'wait' && t >= r.at) r.state = 'up'
        if (r.state === 'up') {
          r.vy += 300 * dt
          r.x += r.vx * dt
          r.y += r.vy * dt
          P.add({ x: r.x + (Math.random() - 0.5) * 2, y: r.y + 4, vx: (Math.random() - 0.5) * 20, vy: 30, g: 60, life: 0.45, size: 2.5, color: Math.random() < 0.5 ? '#ffe9b0' : '#ffffff' })
          if (r.vy > -70 || r.y < scene.H * 0.12) {
            r.state = 'boom'
            r.boomAt = t
            flashes.push({ x: r.x, y: r.y, t, col: r.pal[0] })
            const m = 46 + ((Math.random() * 26) | 0)
            for (let i = 0; i < m; i++) {
              const a = (i / m) * Math.PI * 2 + Math.random() * 0.2
              const v = 90 + Math.random() * 110
              P.add({ x: r.x, y: r.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 70, drag: 1.3, life: 1.2 + Math.random() * 0.9, size: 3 + Math.random() * 2.5, color: r.pal[i % 3], shape: i % 4 === 0 ? 'star' : 'square' })
            }
          }
        }
        if (r.state === 'boom' && r.crackle && t - r.boomAt > 0.55 && !r.crackled) {
          // треск: россыпь мелких белых вспышек на месте взрыва
          r.crackled = true
          for (let i = 0; i < 26; i++) P.add({ x: r.x + (Math.random() - 0.5) * 120, y: r.y + (Math.random() - 0.3) * 100, life: 0.25 + Math.random() * 0.4, size: 2 + Math.random() * 2, color: '#ffffff', shape: 'star' })
        }
      }
      for (let i = flashes.length - 1; i >= 0; i--) if (t - flashes[i].t > 0.35) flashes.splice(i, 1)
      if (rockets.every((r) => r.state === 'boom') && t > rockets[rockets.length - 1].at + 2.8) done = true
    },
    draw(ctx) {
      for (const f of flashes) {
        const k = 1 - (t - f.t) / 0.35
        const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, 70)
        g.addColorStop(0, `rgba(255,255,255,${0.55 * k})`)
        g.addColorStop(1, 'rgba(255,255,255,0)')
        ctx.fillStyle = g
        ctx.fillRect(f.x - 70, f.y - 70, 140, 140)
      }
      for (const r of rockets) {
        if (r.state !== 'up') continue
        ctx.fillStyle = '#ffe9b0'
        ctx.fillRect(r.x - 2, r.y - 5, 4, 8)
        ctx.fillStyle = r.pal[0]
        ctx.fillRect(r.x - 2, r.y - 7, 4, 3)
      }
    }
  }
}
