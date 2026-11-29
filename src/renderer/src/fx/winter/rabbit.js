import { sprite, put, joint, seg, lerp, easeInOut, easeOut, spring } from './engine.js'

// снежный кролик (смотрит вправо). Пиксели: W — блик, w — мех, s — тень, k — глаз, p — розовый
const PAL = { W: '#ffffff', w: '#eceff2', s: '#c3cbd6', k: '#1c1c24', p: '#f3a7bb', g: '#9aa5b3' }
// бурый кролик (заяц-русак) — для пары
const BROWN = { W: '#c9a27c', w: '#a87d56', s: '#7f5a3b', k: '#1c1c24', p: '#e7a2a8', g: '#6a4a31' }
const cache = {}
const sprites = (pal = PAL) =>
  (cache[pal === PAL ? 'white' : 'brown'] ||= {
    body: sprite(['..WWWWW.', '.wwwwwww', 'wwwwwwww', 'wwwwwwww', '.ssssss.'], pal),
    head: sprite(['.WWW..', 'wwwkw.', 'wwwwwp', '.sss..'], pal),
    headFront: sprite(['.WWWW.', 'wkwwkw', 'wwppww', 'wwwwww', '.ssss.'], pal),
    headBlink: sprite(['.WWWW.', 'wswwsw', 'wwppww', 'wwwwww', '.ssss.'], pal),
    ear: sprite(['.W', 'wp', 'wp', 'wp', 'ww'], pal),
    earFar: sprite(['.s', 'sg', 'sg', 'sg', 'ss'], pal),
    backLeg: sprite(['ww..', 'ssss'], pal),
    backLegFar: sprite(['ss..', 'gggg'], pal),
    frontLeg: sprite(['w', 'w', 's'], pal),
    tail: sprite(['WW', 'Ww'], { ...pal, W: '#ffffff', w: '#eef0f2' })
  })
const HEART = sprite(['.pp.pp.', 'ppppppp', 'ppppppp', '.ppppp.', '..ppp..', '...p...'], { p: '#ff5d8f' })

/** Нарисовать кролика по состоянию st (x, y, body, leg, fleg, sx, sy, head, front, blink, dir). */
function drawRabbit(ctx, scene, st, ears, pal = PAL) {
  const s = sprites(pal)
  const P = scene.P
  ctx.save()
  ctx.translate(st.x, scene.ground + st.y * P)
  ctx.scale(P * st.sx * (st.dir || 1), P * st.sy)
  ctx.fillStyle = 'rgba(20,40,70,0.25)'
  ctx.fillRect(-4, -0.4, 8, 0.8)
  joint(ctx, 0, 0, st.body, () => {
    joint(ctx, -2.6, -2.2, st.leg, () => put(ctx, s.backLegFar, 1, 0))
    joint(ctx, 2.2, -2.2, st.fleg || 0, () => put(ctx, s.frontLeg, 0, 0, 0.8))
    joint(ctx, -4.2, -6.2, 0, () => put(ctx, s.tail, 1, 1))
    put(ctx, s.body, 4, 7)
    joint(ctx, -3.2, -2.2, st.leg, () => put(ctx, s.backLeg, 1, 0))
    joint(ctx, 2.8, -2.2, st.fleg || 0, () => put(ctx, s.frontLeg, 0, 0))
    joint(ctx, 2.7, -6.0, st.head, () => {
      const er = ears.rot ?? -0.25
      if (st.front > 0.5) {
        joint(ctx, -1.6, -3.6, er * 0.3 - 0.15 + (ears.twitch || 0), () => put(ctx, s.ear, 1, 5))
        joint(ctx, 1.6, -3.6, -er * 0.3 + 0.15, () => put(ctx, s.ear, 1, 5))
        put(ctx, st.blink ? s.headBlink : s.headFront, 3, 4)
      } else {
        joint(ctx, 0.9, -2.6, er + 0.15, () => put(ctx, s.earFar, 1, 5))
        put(ctx, s.head, 1, 3)
        joint(ctx, 1.6, -2.6, er + (ears.twitch || 0), () => put(ctx, s.ear, 1, 5))
      }
    })
  })
  ctx.restore()
}

/** Прыжок: u — доля прыжка 0..1, h — высота. Меняет позу st. */
function hopPose(st, u, h) {
  st.y = -Math.sin(Math.PI * u) * h
  st.body = -0.38 * Math.cos(Math.PI * u) * Math.min(1, h / 6)
  st.leg = Math.sin(Math.PI * u) * 1.0
  st.fleg = -Math.sin(Math.PI * u) * 0.9
  const land = Math.max(0, 1 - Math.min(u, 1 - u) / 0.12)
  st.sx = 1 + 0.14 * land
  st.sy = 1 - 0.16 * land
}
function sitPose(st) {
  st.y = 0
  st.body = 0
  st.leg = 0
  st.fleg = 0
  st.sx = st.sy = 1
}

/**
 * Кролик: выпрыгивает слева, садится, принюхивается, поводит ушами, поворачивает голову к нам,
 * моргает — и стремительно убегает вправо.
 */
export function rabbit(scene) {
  const st = { x: -40, y: 0, body: 0, leg: 0, sx: 1, sy: 1, head: 0, front: 0, blink: false, done: false }
  const stopX = scene.W * (0.22 + Math.random() * 0.12)
  const HOPS = 4
  const hopT = 0.46
  const tIn = HOPS * hopT
  let t = 0
  const ears = {}
  let lastY = 0

  /** Один прыжок: u — доля прыжка 0..1, высота h. */
  const hop = (u, h) => {
    st.y = -Math.sin(Math.PI * u) * h
    st.body = -0.38 * Math.cos(Math.PI * u) * Math.min(1, h / 10)
    st.leg = Math.sin(Math.PI * u) * 1.0
    st.fleg = -Math.sin(Math.PI * u) * 0.9
    // приземление/толчок — сплющиться
    const land = Math.max(0, 1 - Math.min(u, 1 - u) / 0.12)
    st.sx = 1 + 0.14 * land
    st.sy = 1 - 0.16 * land
  }

  return {
    get done() {
      return st.done
    },
    update(dt) {
      t += dt
      st.blink = false
      st.head = 0
      st.front = 0
      st.fleg = 0
      if (t < tIn) {
        // прыжки к месту остановки
        const k = t / hopT
        const u = k % 1
        st.x = lerp(-40, stopX, Math.min(1, (Math.floor(k) + easeInOut(u)) / HOPS))
        hop(u, 6)
      } else {
        const tt = t - tIn
        st.y = 0
        st.leg = 0
        st.body = 0
        st.sx = st.sy = 1
        const tDash = 4.2
        if (tt < tDash) {
          // сидит: дыхание, принюхивание, поворот к зрителю
          const breathe = Math.sin(tt * 5) * 0.02
          st.sy = 1 + breathe
          if (tt > 0.3 && tt < 1.3) st.head = Math.sin(tt * 34) * 0.05 + 0.08 // нюхает
          const look = seg(tt, 1.4, 1.65) * (1 - seg(tt, 3.5, 3.7))
          st.front = look
          if (tt > 2.55 && tt < 2.68) st.blink = true
          if (tt > 3.15 && tt < 3.26) st.blink = true
          if (look > 0.5) st.head = Math.sin((tt - 1.6) * 2.2) * 0.12 // наклоняет голову, разглядывая
          // перед рывком — присесть
          const crouch = seg(tt, 3.8, tDash)
          st.sy = 1 - 0.18 * easeOut(crouch)
          st.sx = 1 + 0.1 * easeOut(crouch)
          st.body = 0.12 * crouch
          if (tt > 1.0 && tt < 1.25) ears.twitch = Math.sin((tt - 1.0) * 60) * 0.5
          else ears.twitch = 0
        } else {
          // рывок: длинные быстрые прыжки
          const d = tt - tDash
          const ht = 0.3
          const u = (d / ht) % 1
          st.x = stopX + (d / ht) * 78
          hop(u, 5)
          st.body += 0.1
          if (u < 0.05 && Math.random() < 0.5) scene.particles.splash(st.x - 10, scene.ground, 3, 0.4)
          if (st.x > scene.W + 60) st.done = true
        }
      }
      // уши отстают от движения (пружинка), при наборе высоты — откидываются назад
      const vy = (st.y - lastY) / Math.max(dt, 1e-3)
      lastY = st.y
      spring(ears, 'rot', -0.25 + vy * 0.004 + (st.front ? -0.1 : 0), dt, 22, 0.7)
      // приземлился — взметнулся снег
      if (st.y > -0.5 && st.wasAir) scene.particles.splash(st.x, scene.ground, 5, 0.45)
      st.wasAir = st.y < -2
    },
    draw(ctx) {
      drawRabbit(ctx, scene, st, ears)
    }
  }
}

/**
 * Два кролика — белый и бурый — прыгают навстречу, встречаются посередине, трутся носами
 * (над ними всплывает сердечко), вместе смотрят на нас и убегают вдвоём.
 */
export function rabbits(scene) {
  const W = scene.W
  const meet = W * (0.36 + Math.random() * 0.1)
  const A = { x: -40, dir: 1, y: 0, body: 0, leg: 0, sx: 1, sy: 1, head: 0, front: 0 }
  const B = { x: W + 40, dir: -1, y: 0, body: 0, leg: 0, sx: 1, sy: 1, head: 0, front: 0 }
  const ea = {}
  const eb = {}
  const hopT = 0.44
  const gap = scene.P * 7.8 // носы встречаются ровно посередине
  const IN = 3.6
  let t = 0
  let done = false
  let heart = null
  return {
    get done() {
      return done
    },
    update(dt) {
      t += dt
      for (const r of [A, B]) (r.blink = false), (r.front = 0), (r.head = 0)
      if (t < IN) {
        // прыгают навстречу
        const u = (t / hopT) % 1
        const k = Math.min(1, t / IN)
        A.x = lerp(-40, meet - gap, easeInOut(k))
        B.x = lerp(W + 40, meet + gap, easeInOut(k))
        hopPose(A, u, 6)
        hopPose(B, (u + 0.5) % 1, 6)
      } else {
        const tt = t - IN
        if (tt < 4.4) {
          sitPose(A)
          sitPose(B)
          A.sy = B.sy = 1 + Math.sin(tt * 5) * 0.02
          // тянутся носами друг к другу и трутся
          if (tt > 0.4 && tt < 1.9) {
            const k = Math.sin(Math.min(1, (tt - 0.4) / 0.3) * Math.PI * 0.5)
            A.head = B.head = 0.22 * k + Math.sin(tt * 26) * 0.04
            A.x = meet - gap + 1.5 * k
            B.x = meet + gap - 1.5 * k
            if (!heart && tt > 0.9) heart = { x: meet, y: scene.ground - scene.P * 11, t: 0 }
          }
          // вместе смотрят на нас
          if (tt > 2.2 && tt < 3.8) {
            A.front = B.front = 1
            A.head = Math.sin(tt * 2.4) * 0.1
            B.head = -Math.sin(tt * 2.4 + 0.6) * 0.1
            if (tt > 2.9 && tt < 3.02) A.blink = true
            if (tt > 3.15 && tt < 3.27) B.blink = true
          }
          if (tt > 4.0) B.dir = 1 // бурый разворачивается
        } else {
          // убегают вдвоём вправо, догоняя друг друга
          const d = tt - 4.4
          const u = (d / 0.32) % 1
          A.x = meet - gap + (d / 0.32) * 70
          B.x = meet + gap + (d / 0.32) * 70
          hopPose(A, u, 5)
          hopPose(B, (u + 0.35) % 1, 5)
          if (A.x > W + 60 && B.x > W + 60) done = true
        }
      }
      for (const [r, e] of [[A, ea], [B, eb]]) spring(e, 'rot', -0.25 - (r.y < -1 ? 0.25 : 0), dt, 22, 0.7)
      if (heart) {
        heart.t += dt
        heart.y -= 18 * dt
        if (heart.t > 0.3 && heart.t < 0.34) for (let i = 0; i < 6; i++) scene.particles.sparkle(heart.x, heart.y, ['#ff9bbd', '#ffffff', '#ff5d8f'])
        if (heart.t > 1.8) heart.gone = true
      }
    },
    draw(ctx) {
      drawRabbit(ctx, scene, B, eb, BROWN)
      drawRabbit(ctx, scene, A, ea)
      if (heart && !heart.gone) {
        const k = Math.min(1, heart.t / 0.25)
        const fade = 1 - Math.max(0, (heart.t - 1.3) / 0.5)
        ctx.save()
        ctx.globalAlpha = fade
        ctx.translate(heart.x, heart.y)
        const sc = scene.P * 0.75 * (0.6 + 0.4 * k) * (1 + Math.sin(heart.t * 10) * 0.06)
        ctx.scale(sc, sc)
        put(ctx, HEART, 3.5, 6)
        ctx.restore()
      }
    }
  }
}
