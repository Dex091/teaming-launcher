import { sprite, put, joint, seg, lerp, easeInOut, spring } from './engine.js'

// белая медведица (смотрит вправо): W — блик, w — мех, s — тень, d — дальние лапы, k — глаз/нос, c — морда
const PAL = { W: '#ffffff', w: '#edf0ec', s: '#c7cfcb', d: '#aab3af', k: '#1a1a20', c: '#ddd6c4' }
let S
const sprites = () =>
  (S ||= {
    body: sprite(['......WWW.....', '..WWWWwwwWWW..', '.wwwwwwwwwwwww', 'wwwwwwwwwwwwww', 'wwwwwwwwwwwwww', 'wwwwwwwwwwwwws', '.sssssssssssss'], PAL),
    head: sprite(['..W....', 'wwwww..', 'wwwkww.', 'wwwwwcc', '.swwcck'], PAL),
    headFront: sprite(['W.....W', 'wwwwwww', 'wkwwwkw', 'wwwcwww', '.wckcw.', '..sss..'], PAL),
    headBlink: sprite(['W.....W', 'wwwwwww', 'wswwwsw', 'wwwcwww', '.wckcw.', '..sss..'], PAL),
    headSniff: sprite(['..W....', 'wwwww..', 'wwwsww.', 'wwwwwcc', '.swwcck'], PAL),
    leg: sprite(['www', 'www', 'www', 'www', 'sss'], PAL),
    legFar: sprite(['sss', 'sss', 'sss', 'sss', 'ddd'], PAL),
    tail: sprite(['WW'], PAL)
  })

/** Один медведь: походка (диагональные пары лап), покачивание, голова. Возвращает объект с состоянием. */
function makeBear(scale) {
  return { x: 0, y: 0, dir: 1, scale, phase: 0, moving: 0, head: 0, front: 0, blink: false, sniff: false, roll: 0, hopY: 0, body: 0, rear: 0, paw: 0 }
}

function drawBear(ctx, scene, b) {
  const s = sprites()
  const P = scene.P * b.scale
  const sw = Math.sin(b.phase) * 0.38 * b.moving
  const bob = -Math.abs(Math.sin(b.phase)) * 0.35 * b.moving
  ctx.save()
  ctx.translate(b.x, scene.ground + b.hopY * scene.P)
  ctx.scale(P * b.dir, P)
  ctx.fillStyle = 'rgba(20,40,70,0.22)'
  ctx.fillRect(-7, -0.4, 14, 0.8)
  // кувырок медвежонка — вращение вокруг центра тела
  joint(ctx, 0, -7, b.roll, () =>
    joint(ctx, 0, 7 + bob, b.body, () =>
      // встаёт на задние лапы: поворот вокруг бедра
      joint(ctx, -5, -4, -b.rear, () => joint(ctx, 5, 4, 0, () => {
      joint(ctx, -4.6, -5.2, -sw + b.rear, () => put(ctx, s.legFar, 1.5, 0))
      joint(ctx, 4.2, -5.2, sw - b.rear * 0.7 - b.paw * 0.5, () => put(ctx, s.legFar, 1.5, 0))
      put(ctx, s.tail, 9, 10)
      put(ctx, s.body, 7, 11)
      joint(ctx, -5.4, -5.2, sw + b.rear, () => put(ctx, s.leg, 1.5, 0))
      joint(ctx, 3.4, -5.2, -sw - b.rear * 0.9 + b.paw * 0.5, () => put(ctx, s.leg, 1.5, 0))
      joint(ctx, 6.2, -8.4, b.head + Math.sin(b.phase * 2) * 0.04 * b.moving, () => {
        if (b.front > 0.5) put(ctx, b.blink ? s.headBlink : s.headFront, 2.5, 4.5)
        else put(ctx, b.sniff ? s.headSniff : s.head, 1, 3)
      })
    }))
    )
  )
  ctx.restore()
}

/**
 * Медведица с двумя медвежатами. Идут слева направо; медведица останавливается и смотрит на нас,
 * один медвежонок отстаёт — нюхает снег, потом догоняет вприпрыжку и кувыркается.
 */
export function bears(scene) {
  const mom = makeBear(1)
  const c1 = makeBear(0.56)
  const c2 = makeBear(0.5)
  const all = [c2, c1, mom]
  const W = scene.W
  const stopX = W * (0.5 + Math.random() * 0.08)
  const speed = 55
  let t = 0
  let done = false
  mom.x = -60
  c1.x = -110
  c2.x = -170
  let c2state = 'walk'
  let c2wait = 0
  let momStop = 0
  let flake = null
  const st = {}

  return {
    get done() {
      return done
    },
    update(dt) {
      t += dt
      // медведица: идёт, останавливается, смотрит на нас, ждёт малыша, уходит
      if (momStop === 0 && mom.x >= stopX) momStop = t
      const stopped = momStop && t - momStop < 3.6
      mom.moving = spring(st, 'mm', stopped ? 0 : 1, dt, 10, 0.6)
      if (!stopped) mom.x += speed * dt * (momStop ? 1.15 : 1)
      mom.phase += dt * 6.2 * mom.moving
      mom.front = momStop && t - momStop > 0.6 && t - momStop < 2.6 ? 1 : 0
      mom.blink = momStop && t - momStop > 1.7 && t - momStop < 1.82
      mom.head = mom.front ? Math.sin((t - momStop) * 2) * 0.08 : 0
      // пока мама стоит — малыш встаёт на задние лапы и ловит падающую снежинку
      const ms = momStop ? t - momStop : -1
      if (ms > 0.2 && ms < 3.3) {
        if (!flake && ms < 0.4) flake = { x: c1.x + 26, y: scene.ground - 120, t: 0 }
        c1.rear = spring(st, 'r1', ms < 2.5 ? 0.95 : 0, dt, 12, 0.62)
        c1.paw = ms < 2.5 ? Math.sin(t * 13) : 0
        c1.head = ms < 2.5 ? -0.25 : 0
      } else {
        c1.rear = spring(st, 'r1', 0, dt, 12, 0.62)
        c1.paw = 0
      }
      if (flake && !flake.caught) {
        flake.t += dt
        flake.y += 40 * dt
        flake.x += Math.sin(flake.t * 3) * 14 * dt
        // поймал!
        if (ms > 2.3) {
          flake.caught = true
          for (let i = 0; i < 10; i++) scene.particles.sparkle(flake.x, flake.y, ['#ffffff', '#bfefff', '#e6f6ff'])
        }
      }
      // первый малыш — держится за мамой
      const gap1 = mom.x - 74 - c1.x
      c1.moving = spring(st, 'm1', Math.abs(gap1) > 4 ? 1 : 0, dt, 10, 0.6)
      c1.x += Math.max(-10, Math.min(speed * 1.25, gap1 * 1.6)) * dt
      c1.phase += dt * 9 * c1.moving
      // второй малыш — отвлекается, догоняет, кувыркается
      if (c2state === 'walk') {
        c2.x += speed * 0.9 * dt
        c2.moving = 1
        if (c2.x > W * 0.27) (c2state = 'sniff'), (c2wait = t)
      } else if (c2state === 'sniff') {
        c2.moving = spring(st, 'm2', 0, dt, 12, 0.6)
        c2.head = 0.45 + Math.sin(t * 22) * 0.05 // голова к снегу, принюхивается
        c2.sniff = true
        if (t - c2wait > 2.1) (c2state = 'run'), (c2.head = 0), (c2.sniff = false)
      } else if (c2state === 'run') {
        c2.moving = 1.3
        c2.x += speed * 2.6 * dt
        c2.hopY = -Math.abs(Math.sin(c2.phase * 0.5)) * 2.2 // вприпрыжку
        if (c2.x > c1.x - 50) (c2state = 'roll'), (c2wait = t)
      } else if (c2state === 'roll') {
        const u = Math.min(1, (t - c2wait) / 0.7)
        c2.roll = easeInOut(u) * Math.PI * 2
        c2.hopY = -Math.sin(Math.PI * u) * 4
        c2.x += speed * 1.8 * dt
        if (u >= 1) {
          c2state = 'follow'
          c2.roll = 0
          c2.hopY = 0
          scene.particles.splash(c2.x, scene.ground, 8, 0.5)
        }
      } else {
        const gap2 = c1.x - 46 - c2.x
        c2.moving = Math.abs(gap2) > 4 ? 1 : 0
        c2.x += Math.max(-10, Math.min(speed * 1.3, gap2 * 1.6)) * dt
      }
      c2.phase += dt * 9 * c2.moving
      if (c2state === 'run') c2.phase += dt * 6
      if (c2.x > W + 80 && c1.x > W + 80 && mom.x > W + 80) done = true
    },
    draw(ctx) {
      for (const b of all) drawBear(ctx, scene, b)
      if (flake && !flake.caught) {
        // большая медленная снежинка
        ctx.save()
        ctx.translate(flake.x, flake.y)
        ctx.rotate(flake.t * 1.5)
        ctx.fillStyle = '#ffffff'
        const r = 6
        for (let i = 0; i < 3; i++) {
          ctx.rotate(Math.PI / 3)
          ctx.fillRect(-r, -1, r * 2, 2)
        }
        ctx.fillRect(-2, -2, 4, 4)
        ctx.restore()
      }
    }
  }
}
