import { sprite, put, joint, seg, lerp, easeInOut, easeOut, easeIn, spring } from './engine.js'

// песец (смотрит вправо): W — блик, w — мех, s — тень, g — серые кончики, k — глаз, n — нос
const PAL = { W: '#ffffff', w: '#eef1f4', s: '#c8d0da', g: '#97a3b2', k: '#1a1a20', n: '#2b2b33' }
let S
const sprites = () =>
  (S ||= {
    body: sprite(['.WWWWWWW.', 'wwwwwwwww', 'wwwwwwwww', '.sssssss.'], PAL),
    head: sprite(['.www...', 'wwwkww.', 'wwwwwwn', '.sss...'], PAL),
    headClosed: sprite(['.www...', 'wwwsww.', 'wwwwwwn', '.sss...'], PAL),
    ear: sprite(['.g', 'ww', 'ws'], PAL),
    tail: sprite(['..wwww', 'Wwwwww', 'gWwww.'], PAL),
    leg: sprite(['w', 'w', 'w', 's'], PAL),
    legFar: sprite(['s', 's', 's', 'g'], PAL),
    cap: sprite(['.WW.', 'WWWW', 'sWWs'], PAL)
  })

/**
 * Песец «мышкует»: прибегает, прислушивается (уши торчком, голова набок), приседает,
 * прыгает высоко и ныряет головой в сугроб — торчат хвост и задние лапы. Выныривает со снегом
 * на голове, отряхивается и убегает.
 */
export function fox(scene, opt) {
  const W = scene.W
  const f = { x: -50, y: 0, body: 0, phase: 0, moving: 1, head: 0, ears: 0, crouch: 0, cap: false, closed: false, legs: 0 }
  const stopX = W * (opt === 'fixed' ? 0.3 : 0.24 + Math.random() * 0.14)
  const tail = {}
  let t = 0
  let done = false
  let arrive = 0
  let jumpFrom = 0
  const st = {}

  return {
    get done() {
      return done
    },
    update(dt) {
      t += dt
      f.closed = false
      if (!arrive) {
        f.x += 78 * dt
        f.phase += dt * 13
        f.y = -Math.abs(Math.sin(f.phase)) * 0.8
        if (f.x >= stopX) arrive = t
      } else {
        const tt = t - arrive
        f.moving = spring(st, 'mv', 0, dt, 12, 0.6)
        if (tt < 0.4) f.y = 0
        else if (tt < 1.9) {
          // прислушивается: уши вперёд, голова резко набок — то в одну, то в другую сторону
          f.ears = spring(st, 'ear', 0.35, dt, 20, 0.6)
          const k = tt < 0.95 ? 0.32 : tt < 1.5 ? -0.28 : 0.1
          f.head = spring(st, 'hd', k, dt, 26, 0.55)
          if (tt > 1.6 && tt < 1.72) f.closed = true
        } else if (tt < 2.5) {
          // присел, ёрзает задом — сейчас прыгнет
          f.crouch = easeOut(seg(tt, 1.9, 2.15))
          f.body = -0.12 * f.crouch + Math.sin(tt * 40) * 0.04 * f.crouch
          f.head = spring(st, 'hd', 0.25, dt)
        } else if (tt < 3.15) {
          // прыжок: высокая дуга, в верхней точке разворачивается носом вниз
          if (!jumpFrom) jumpFrom = f.x
          const u = (tt - 2.5) / 0.65
          f.crouch = 0
          f.x = jumpFrom + u * 95
          f.y = -Math.sin(Math.PI * Math.min(1, u * 0.85)) * 18 + (u > 0.85 ? (u - 0.85) * 40 : 0)
          f.body = lerp(-0.7, 1.45, easeIn(u))
          f.legs = 1
          f.head = 0
        } else if (tt < 4.7) {
          // в сугробе: снаружи только зад, хвост и задние лапы, болтает ими
          if (!st.splash) {
            st.splash = true
            scene.particles.splash(f.x + 18, scene.ground, 26, 1.2)
          }
          f.body = 1.5 + Math.sin(tt * 13) * 0.12
          f.y = 3
          f.legs = 2
          if (Math.random() < dt * 8) scene.particles.splash(f.x + 10, scene.ground, 2, 0.4)
        } else if (tt < 5.2) {
          // выныривает со снегом на голове
          const u = (tt - 4.7) / 0.5
          f.body = lerp(1.5, 0, easeOut(u))
          f.y = lerp(3, 0, easeOut(Math.min(1, u * 1.4))) - Math.sin(Math.PI * u) * 5
          f.cap = true
          f.legs = 0
          if (!st.out) {
            st.out = true
            scene.particles.splash(f.x + 12, scene.ground, 14, 0.8)
          }
        } else if (tt < 6.2) {
          // отряхивается: быстрая дрожь, снег слетает с головы
          f.y = 0
          f.body = Math.sin(tt * 46) * 0.13 * (1 - seg(tt, 5.2, 6.2))
          f.head = Math.sin(tt * 46 + 1) * 0.2 * (1 - seg(tt, 5.2, 6.2))
          if (tt > 5.45 && f.cap) {
            f.cap = false
            scene.particles.splash(f.x + 16, scene.ground - 20, 12, 0.6)
          }
        } else {
          // довольный — убегает
          f.moving = 1
          f.x += 105 * dt
          f.phase += dt * 15
          f.y = -Math.abs(Math.sin(f.phase)) * 1
          f.ears = spring(st, 'ear', 0, dt)
          f.head = 0
          if (f.x > W + 60) done = true
        }
      }
      spring(tail, 'r', -0.15 + Math.sin(t * 5) * 0.12 - f.body * 0.4, dt, 14, 0.7)
    },
    draw(ctx) {
      const s = sprites()
      const P = scene.P
      const sw = Math.sin(f.phase) * 0.55 * f.moving
      ctx.save()
      ctx.translate(f.x, scene.ground + f.y * P)
      ctx.scale(P, P)
      if (f.legs !== 2 && f.y > -1) {
        ctx.fillStyle = 'rgba(20,40,70,0.22)'
        ctx.fillRect(-5, -0.4, 10, 0.8)
      }
      joint(ctx, 0, f.crouch * 1.2, f.body, () => {
        const back = f.legs === 1 ? 0.9 : f.legs === 2 ? Math.sin(t * 22) * 0.6 : -sw
        const fr = f.legs === 1 ? -1.1 : sw
        joint(ctx, -3, -3.2, back, () => put(ctx, s.legFar, 0.5, 0))
        joint(ctx, 3, -3.2, f.legs === 1 ? -1.1 : -sw, () => put(ctx, s.legFar, 0.5, 0))
        joint(ctx, -4.2, -5.6, tail.r ?? 0, () => put(ctx, s.tail, 6, 1))
        put(ctx, s.body, 4.5, 7)
        joint(ctx, -3.6, -3.2, f.legs === 1 ? 0.9 : f.legs === 2 ? -Math.sin(t * 22) * 0.6 : sw, () => put(ctx, s.leg, 0.5, 0))
        joint(ctx, 3.6, -3.2, fr, () => put(ctx, s.leg, 0.5, 0))
        joint(ctx, 4, -6, f.head, () => {
          joint(ctx, 0.4, -2.6, -0.2 + f.ears, () => put(ctx, s.ear, 1, 3))
          put(ctx, f.closed ? s.headClosed : s.head, 1, 3)
          joint(ctx, 1.5, -2.6, -0.1 + f.ears, () => put(ctx, s.ear, 1, 3))
          if (f.cap) joint(ctx, 2, -3, 0.1, () => put(ctx, s.cap, 2, 3))
        })
      })
      ctx.restore()
    }
  }
}
