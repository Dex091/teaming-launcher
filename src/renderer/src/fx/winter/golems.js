import { sprite, put, joint, seg, lerp, easeInOut, easeIn, easeOut, spring } from './engine.js'

// ─── снежный голем ───
const SNOW = { W: '#ffffff', w: '#eef3f7', s: '#c6d2dd', O: '#f59a3a', o: '#e0802a', d: '#a85a1c', y: '#ffd23c', g: '#5f6a2a', b: '#6b4a2b', B: '#4a3220' }
// ─── железный голем ───
const IRON = { I: '#efe9de', i: '#d9d2c4', s: '#b4ab99', d: '#8e8574', v: '#4f7f3a', V: '#76a852', r: '#9c2a1c', n: '#cfc6b6' }
let S
const sprites = () =>
  (S ||= {
    ball: sprite(['..wWWWw..', '.wwwwwwww', 'wwwwwwwww', 'wwwwwwwww', 'wwwwwwwws', '.wwwwwss.', '..sssss..'], SNOW),
    chest: sprite(['..WWW..', '.wwwwww', 'wwwwwww', 'wwwwwww', '.wwwwss', '..sss..'], SNOW),
    pumpkin: sprite(['...gg..', '.OOOOO.', 'OOOOyOO', 'ooooooo', 'ooooyyo', 'ooooooo', '.ddddd.'], SNOW),
    pumpkinFront: sprite(['...gg..', '.OOOOO.', 'OyOOOyO', 'ooooooo', 'oyyyyyo', 'ooooooo', '.ddddd.'], SNOW),
    stick: sprite(['b..', 'b..', 'b..', 'b..', 'b..', 'bb.', 'b.b'], SNOW),
    stickFar: sprite(['B..', 'B..', 'B..', 'B..', 'B..', 'BB.', 'B.B'], SNOW),
    snowball: sprite(['.WW.', 'Wwww', 'wwws', '.ss.'], SNOW),
    leg: sprite(['iiii', 'iiii', 'iiii', 'iiii', 'iiii', 'iiii', 'ssss', 'dddd'], IRON),
    legFar: sprite(['ssss', 'ssss', 'ssss', 'ssss', 'ssss', 'ssss', 'dddd', 'dddd'], IRON),
    torso: sprite(['..IIIIII..', '.iiiiiiii.', 'iiiiiiiiii', 'iiiviiiiii', 'iiivViiiii', 'iiiiviiiii', 'iiiiiViiii', '.iiiiiiii.', '..iiiiii..', '..ssssss..', '..iiiiii..'], IRON),
    ghead: sprite(['IIIIII.', 'iiiiii.', 'iiiiri.', 'iiiiiin', 'iiiiiin', 'iiiiii.', 'ssssss.'], IRON),
    gheadFront: sprite(['IIIIII', 'iiiiii', 'iriiri', 'iinnii', 'iinnii', 'iiiiii', 'ssssss'], IRON),
    arm: sprite(['iii', 'iii', 'iii', 'iVi', 'ivi', 'iii', 'iii', 'iii', 'iii', 'iii', 'iii', 'sss', 'ddd'], IRON),
    poppy: sprite(['.r.', 'rRr', '.r.', '.g.', 'gg.'], { r: '#e0242f', R: '#3a1010', g: '#3f8a35' }),
    armFar: sprite(['sss', 'sss', 'sss', 'sss', 'sss', 'sss', 'sss', 'sss', 'sss', 'sss', 'sss', 'ddd', 'ddd'], IRON)
  })

/**
 * Снежный голем: выкатывается справа, останавливается и бросает три снежка (замах — бросок — снежок
 * летит дугой и разбивается брызгами), гордо покачивается, поворачивает тыкву к нам и уезжает.
 */
export function snowGolem(scene, opt) {
  const W = scene.W
  // иногда последний снежок летит прямо в нас
  const toScreen = opt === 'screen' || (opt !== 'ground' && Math.random() < 0.55)
  const g = { x: W + 40, dir: -1, arm: 0.25, armFar: -0.2, lean: 0, front: 0 }
  const stopX = W * (0.6 + Math.random() * 0.1)
  const balls = []
  let t = 0
  let done = false
  let stopAt = 0
  let thrown = 0
  const st = {}
  let trail = 0

  const handPos = () => {
    // кисть: шарнир плеча (1, -9) + длина палки 6.5 под углом руки (в единицах спрайта)
    const a = g.arm + g.lean
    const hx = 1 + Math.sin(-a) * 6.5
    const hy = -9 + Math.cos(a) * 6.5
    return [g.x + hx * scene.P * 1.25 * g.dir, scene.ground + (hy + g.bob) * scene.P * 1.25]
  }

  return {
    get done() {
      return done
    },
    update(dt) {
      t += dt
      const moving = !stopAt || t - stopAt > 5.4
      if (!stopAt && g.x <= stopX) stopAt = t
      if (moving) {
        if (stopAt && g.dir < 0) g.dir = 1 // развернулся и уезжает обратно
        g.x += g.dir * 70 * dt
        g.bob = -Math.abs(Math.sin(t * 7)) * 0.7
        g.wobble = Math.sin(t * 7) * 0.06
        trail += dt
        if (trail > 0.12) {
          trail = 0
          scene.particles.add({ x: g.x - g.dir * 10, y: scene.ground - 1, life: 1.6, size: 3, color: '#e8f2fb' })
        }
        g.arm = spring(st, 'arm', 0.25 + Math.sin(t * 7) * 0.2, dt)
      } else {
        const tt = t - stopAt
        g.bob = spring(st, 'bob', 0, dt)
        g.wobble = spring(st, 'wob', 0, dt)
        // три броска: замах 0.35 с — бросок 0.15 с — пауза
        const k = Math.floor((tt - 0.4) / 1.15)
        const u = (tt - 0.4 - k * 1.15) / 1.15
        if (tt > 0.4 && k < 3) {
          if (u < 0.32) g.arm = lerp(0.25, 2.7, easeOut(u / 0.32)) // назад и вверх
          else if (u < 0.45) g.arm = lerp(2.7, -1.3, easeIn((u - 0.32) / 0.13)) // вперёд!
          else g.arm = lerp(-1.3, 0.25, easeOut(Math.min(1, (u - 0.45) / 0.4)))
          g.lean = u > 0.32 && u < 0.6 ? 0.14 : spring(st, 'lean', 0, dt)
          if (u >= 0.4 && thrown <= k) {
            thrown = k + 1
            const [hx, hy] = handPos()
            if (k === 2 && toScreen) scene.addFx(screenSplat(scene, hx, hy))
            else balls.push({ x: hx, y: hy, vx: g.dir * (230 + Math.random() * 70), vy: -(240 + Math.random() * 60), rot: 0 })
          }
        } else if (tt > 3.9) {
          // гордо покачивается и поворачивает тыкву к нам
          g.wobble = Math.sin(tt * 9) * 0.08 * (1 - seg(tt, 4.2, 5.2))
          g.front = tt > 4.1 && tt < 5.1 ? 1 : 0
          g.arm = spring(st, 'arm', 0.25, dt)
        }
      }
      g.armFar = -g.arm * 0.4 - 0.2
      for (const b of balls) {
        b.vy += 620 * dt
        b.x += b.vx * dt
        b.y += b.vy * dt
        b.rot += dt * 10
        if (b.y >= scene.ground - 2 && !b.hit) {
          b.hit = true
          scene.particles.splash(b.x, scene.ground, 16, 0.8)
        }
      }
      for (let i = balls.length - 1; i >= 0; i--) if (balls[i].hit || balls[i].x < -40 || balls[i].x > W + 40) balls.splice(i, 1)
      if (stopAt && g.x > W + 60) done = true
    },
    draw(ctx) {
      const s = sprites()
      const P = scene.P * 1.25
      ctx.save()
      ctx.translate(g.x, scene.ground)
      ctx.scale(P * g.dir, P)
      ctx.fillStyle = 'rgba(20,40,70,0.22)'
      ctx.fillRect(-5, -0.4, 10, 0.8)
      joint(ctx, 0, (g.bob || 0), (g.wobble || 0) + g.lean, () => {
        joint(ctx, -1, -9, g.armFar, () => put(ctx, s.stickFar, 0.5, 0))
        put(ctx, s.ball, 4.5, 7)
        put(ctx, s.chest, 3.5, 12)
        joint(ctx, 0, -11.6, (g.wobble || 0) * 0.6, () => put(ctx, g.front ? s.pumpkinFront : s.pumpkin, 3.5, 7))
        joint(ctx, 1, -9, g.arm, () => put(ctx, s.stick, 0.5, 0))
      })
      ctx.restore()
      for (const b of balls) {
        ctx.save()
        ctx.translate(b.x, b.y)
        ctx.rotate(b.rot)
        ctx.scale(P * 0.9, P * 0.9)
        put(ctx, s.snowball, 2, 2)
        ctx.restore()
      }
    }
  }
}

/** Снежный ком: круг с тенью и «пятнами», которые крутятся при качении. */
function drawSnowball(ctx, x, y, r, angle) {
  const gr = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r)
  gr.addColorStop(0, '#ffffff')
  gr.addColorStop(0.7, '#e8f0f7')
  gr.addColorStop(1, '#b9c8d6')
  ctx.fillStyle = gr
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = 'rgba(150,175,200,0.55)'
  for (let i = 0; i < 6; i++) {
    const a = angle + i * 1.05
    const rr = r * (0.35 + (i % 3) * 0.18)
    const px = x + Math.cos(a) * rr
    const py = y + Math.sin(a) * rr
    if (Math.hypot(px - x, py - y) < r - 2) ctx.fillRect(px - 1.5, py - 1.5, 3, 3)
  }
}

/**
 * Железный голем катит снежный ком — ком растёт. Ком упирается в сугроб, голем спотыкается и падает
 * вместе с ним, ком разлетается снегом. Голем лежит, поднимается, отряхивается, смотрит на нас и уходит.
 */
export function ironGolem(scene) {
  const W = scene.W
  const g = { x: -70, phase: 0, moving: 1, fall: 0, armPush: -1.25, head: 0, front: 0, shake: 0 }
  const trip = W * (0.48 + Math.random() * 0.08)
  let ball = { x: 0, r: 3, ang: 0, vx: 0, broken: false }
  let t = 0
  let done = false
  let tripAt = 0
  const st = {}

  return {
    get done() {
      return done
    },
    update(dt) {
      t += dt
      const P = scene.P
      if (!tripAt) {
        // толкает ком: шаги тяжёлые и медленные, ком растёт
        g.x += 60 * dt
        g.phase += dt * 6
        ball.r = lerp(3, 7.5, Math.min(1, (g.x + 70) / (trip + 70)))
        ball.x = g.x + (14 + ball.r) * P
        ball.ang += (60 * dt) / (ball.r * P)
        g.armPush = -1.25 + Math.sin(g.phase) * 0.06
        if (Math.random() < dt * 6) scene.particles.add({ x: ball.x - ball.r * P * 0.6, y: scene.ground - 1, vx: -10, vy: -20, g: 80, life: 0.8, size: 2.5, color: '#eaf3fb' })
        if (g.x >= trip) (tripAt = t), (ball.vx = 120)
      } else {
        const tt = t - tripAt
        // падение вперёд вокруг носка (0.55 с, с ускорением)
        g.moving = spring(st, 'mv', 0, dt, 14, 0.6)
        if (tt < 0.55) g.fall = easeIn(tt / 0.55) * 1.42
        else if (tt < 2.2) {
          g.fall = 1.42 + Math.sin((tt - 0.55) * 12) * 0.03 * (1 - seg(tt, 0.55, 1.2)) // удар и лёгкая отдача
          g.armPush = -1.6 + Math.sin(tt * 9) * 0.25 * (1 - seg(tt, 1.2, 2.2)) // барахтается
        } else if (tt < 3.1) {
          g.fall = 1.42 * (1 - easeInOut((tt - 2.2) / 0.9)) // поднимается
          g.armPush = lerp(-1.6, 0.1, easeInOut((tt - 2.2) / 0.9))
        } else if (tt < 3.8) {
          g.fall = 0
          g.shake = Math.sin(tt * 40) * 0.09 * (1 - seg(tt, 3.1, 3.8)) // отряхивается
          g.armPush = 0.1 + Math.sin(tt * 30) * 0.2
        } else if (tt < 6.1) {
          g.shake = 0
          g.front = tt > 3.9 && tt < 5.9 ? 1 : 0 // смотрит на нас: «ну бывает»
          // и дарит мак — как настоящий железный голем
          g.poppy = tt > 4.3 && tt < 5.7
          g.armPush = spring(st, 'ap', g.poppy ? -1.15 : 0.1, dt, 14, 0.62)
          if (g.poppy && !g.hearted && tt > 4.7) {
            g.hearted = true
            for (let i = 0; i < 8; i++) scene.particles.sparkle(g.x + 18 * scene.P, scene.ground - 16 * scene.P, ['#ff9bbd', '#ffffff', '#ff5d8f'])
          }
        } else {
          g.front = 0
          g.moving = 1
          g.x += 34 * dt
          g.phase += dt * 5
          g.armPush = Math.sin(g.phase) * 0.35
          if (g.x > W + 90) done = true
        }
        if (tt > 0.5 && tt < 0.56 && !g.landed) {
          g.landed = true
          scene.particles.splash(g.x + 14 * P, scene.ground, 22, 1.1)
        }
        // ком катится дальше и разбивается
        if (!ball.broken) {
          ball.x += ball.vx * dt
          ball.vx *= Math.exp(-0.9 * dt)
          ball.ang += (ball.vx * dt) / (ball.r * P)
          if (tt > 0.85) {
            ball.broken = true
            scene.particles.splash(ball.x, scene.ground - ball.r * P * 0.5, 34, 1.4)
          }
        }
      }
    },
    draw(ctx) {
      const s = sprites()
      const P = scene.P
      const sw = Math.sin(g.phase) * 0.3 * g.moving
      if (!ball.broken && ball.r > 0) drawSnowball(ctx, ball.x, scene.ground - ball.r * P, ball.r * P, ball.ang)
      ctx.save()
      ctx.translate(g.x, scene.ground)
      ctx.scale(P, P)
      ctx.fillStyle = 'rgba(20,40,70,0.24)'
      ctx.fillRect(-6, -0.4, 12 + g.fall * 14, 0.8)
      // падение — поворот всей фигуры вокруг носка
      joint(ctx, 3, 0, g.fall, () =>
        joint(ctx, -3, -Math.abs(Math.sin(g.phase)) * 0.4 * g.moving, g.shake, () => {
          joint(ctx, -1, -8.5, -sw, () => put(ctx, s.legFar, 2, 0))
          joint(ctx, -3, -18.5, g.armPush * 0.85 + 0.1, () => put(ctx, s.armFar, 1.5, 0))
          joint(ctx, 1, -8.5, sw, () => put(ctx, s.leg, 2, 0))
          put(ctx, s.torso, 5, 19)
          joint(ctx, 0.5, -18.6, g.shake * 1.5 + Math.sin(g.phase * 2) * 0.03 * g.moving, () =>
            g.front ? put(ctx, s.gheadFront, 3, 7) : put(ctx, s.ghead, 3, 7)
          )
          joint(ctx, 2.5, -18.5, g.armPush, () => {
            put(ctx, s.arm, 1.5, 0)
            if (g.poppy) joint(ctx, 0, 12.6, -g.armPush, () => put(ctx, s.poppy, 1, 5))
          })
        })
      )
      ctx.restore()
    }
  }
}

/** Клякса из снега — заготовка: неровный край из кругов, чуть голубая тень внизу. */
let BLOB
function blob() {
  if (BLOB) return BLOB
  const c = document.createElement('canvas')
  c.width = c.height = 300
  const x = c.getContext('2d')
  const circles = [[150, 150, 72]]
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + Math.random() * 0.3
    const d = 50 + Math.random() * 55
    circles.push([150 + Math.cos(a) * d, 150 + Math.sin(a) * d * 0.85, 14 + Math.random() * 26])
  }
  for (let i = 0; i < 18; i++) {
    const a = Math.random() * Math.PI * 2
    const d = 105 + Math.random() * 35
    circles.push([150 + Math.cos(a) * d, 150 + Math.sin(a) * d, 3 + Math.random() * 6])
  }
  x.fillStyle = '#c9d8e6'
  for (const [cx, cy, r] of circles) x.beginPath(), x.arc(cx + 3, cy + 5, r, 0, Math.PI * 2), x.fill()
  x.fillStyle = '#f7fbff'
  for (const [cx, cy, r] of circles) x.beginPath(), x.arc(cx, cy, r, 0, Math.PI * 2), x.fill()
  const g = x.createRadialGradient(130, 120, 10, 150, 150, 150)
  g.addColorStop(0, 'rgba(255,255,255,0.9)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  x.globalCompositeOperation = 'source-atop'
  x.fillStyle = g
  x.fillRect(0, 0, 300, 300)
  return (BLOB = c)
}

/** Снежок летит прямо в экран, растёт, шлёпается кляксой и медленно стекает. */
function screenSplat(scene, x0, y0) {
  const tx = scene.W * (0.38 + Math.random() * 0.2)
  const ty = scene.H * (0.36 + Math.random() * 0.12)
  const FLY = 0.45
  const drips = Array.from({ length: 4 + ((Math.random() * 3) | 0) }, () => ({ dx: (Math.random() - 0.5) * 150, w: 8 + Math.random() * 10, v: 14 + Math.random() * 22 }))
  let t = 0
  let done = false
  return {
    get done() {
      return done
    },
    update(dt) {
      t += dt
      if (t >= FLY && !this.hit) {
        this.hit = true
        for (let i = 0; i < 30; i++) {
          const a = Math.random() * Math.PI * 2
          const v = 150 + Math.random() * 260
          scene.particles.add({ x: tx, y: ty, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 400, drag: 2, life: 0.5 + Math.random() * 0.4, size: 4 + Math.random() * 6, color: '#ffffff' })
        }
      }
      if (t > FLY + 3.4) done = true
    },
    draw(ctx) {
      if (t < FLY) {
        // летит к нам: растёт с ускорением
        const u = t / FLY
        const e = u * u * u
        const x = lerp(x0, tx, easeOut(u))
        const y = lerp(y0, ty, easeOut(u)) - Math.sin(Math.PI * u) * 60
        const r = lerp(4, 70, e)
        const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r)
        g.addColorStop(0, '#ffffff')
        g.addColorStop(0.75, '#e9f1f8')
        g.addColorStop(1, '#b8c8d8')
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI * 2)
        ctx.fill()
        return
      }
      const k = t - FLY
      const fade = 1 - seg(k, 2.0, 3.4)
      const squash = 1 + Math.max(0, 0.25 - k) * 1.2 // первые доли секунды — расплющивается
      const slide = k * 9
      ctx.save()
      ctx.globalAlpha = 0.94 * fade
      // потёки вниз
      ctx.fillStyle = '#eef5fb'
      for (const d of drips) {
        const len = Math.min(140, k * d.v * 4)
        const px = tx + d.dx * 0.55
        ctx.beginPath()
        ctx.roundRect(px - d.w / 2, ty + slide, d.w, 40 + len, d.w / 2)
        ctx.fill()
      }
      ctx.translate(tx, ty + slide)
      ctx.scale(squash, 1 / squash)
      ctx.drawImage(blob(), -150, -150)
      ctx.restore()
    }
  }
}
