import { sprite, put, joint, seg, lerp, easeInOut, easeOut, spring, catmull } from './engine.js'

// олень (смотрит вправо): b — шерсть, B — блик, d — тень, c — светлое брюхо/хвост, a/A — рога, k — глаз, n — нос, h — копыта
const DEER = { b: '#8b5a3c', B: '#a8724d', d: '#5e3c27', c: '#eadbc4', a: '#e2cfa3', A: '#b9a172', k: '#1a1a20', n: '#2a1e18', h: '#2e241d' }
const DEER_FAR = { b: '#6f4730', B: '#82573b', d: '#4a2f1f', c: '#c9b9a2', a: '#c4b28a', A: '#9c8760', k: '#1a1a20', n: '#2a1e18', h: '#241c16' }
// Дед Мороз и сани
const SANTA = { R: '#d0202f', r: '#9b1521', G: '#ffd05a', g: '#c99a2e', W: '#ffffff', w: '#e7edf3', f: '#f3caa6', k: '#2a1a16', s: '#8f5c2b', S: '#6c4420', '1': '#3cc06a', '2': '#4cc3ff', '3': '#ff7ad9', '4': '#ffd05a' }

let S
const sprites = () => {
  if (S) return S
  const deer = (pal) => ({
    body: sprite(['..BBBBBBB..', '.bbbbbbbbbb', 'cbbbbbbbbbb', 'cbbbbbbbbbb', '.dccccccdd.'], pal),
    neck: sprite(['..b', '.bb', 'bbb', 'cbb', 'cbb'], pal),
    head: sprite(['bbbb..', 'bbkbb.', 'bbbbbb', '.bbbbn'], pal),
    headFront: sprite(['bbbbbb', 'bkbbkb', 'bbbbbb', '.bnnb.'], pal),
    antler: sprite(['a.a..a', 'aa.aa.', '.aAa..', '..A...', '..A...'], pal),
    leg: sprite(['bb', 'bb', 'bb', 'bd', 'dd', 'dd', 'hh'], pal),
    tail: sprite(['cc', 'cc'], pal)
  })
  S = {
    near: deer(DEER),
    far: deer(DEER_FAR),
    sleigh: sprite(['...............GG.', 'RRRRRRRRRRRRRRR.G.', 'RRRRRRRRRRRRRRRRG.', 'RGGGGGGGGGGGGGRRR.', 'rRRRRRRRRRRRRRRRR.', '.rrrrrrrrrrrrrrr..', '..g....g....g...g.', 'GGGGGGGGGGGGGGGGGG'], SANTA),
    coat: sprite(['RRRRRR', 'RRwwRR', 'RRwwRR', 'RRwwRR', 'RRwwRR'], SANTA),
    santaHead: sprite(['wwwww', 'fffff', 'fffkf', 'wwfff', 'wwwww', '.www.'], SANTA),
    hat: sprite(['W....', '.RR..', 'RRRR.', 'RRRRR'], SANTA),
    santaArm: sprite(['RR', 'RR', 'RR', 'ww', 'RR'], SANTA),
    sack: sprite(['..1.2..', '.11322.', '.sssss.', 'sssssss', 'sssssss', 'sSsssss', '.SSSSS.'], SANTA),
    gift: ['1', '2', '3', '4'].map((c) => sprite([`${c}${c}W${c}${c}`, `${c}${c}W${c}${c}`, 'WWWWW', `${c}${c}W${c}${c}`, `${c}${c}W${c}${c}`], SANTA))
  }
  return S
}

/**
 * Олень. pose: phase — шаг/галоп, gait — 'walk' | 'fly' | 'jump', neck — наклон шеи (вниз — пасётся),
 * look — голова поднята к небу, front — смотрит на нас.
 */
function drawDeer(ctx, d, far) {
  const s = far ? sprites().far : sprites().near
  const ph = d.phase || 0
  let fl, fr, bl, br
  if (d.gait === 'fly') {
    // летящий галоп: передние вместе вытягиваются вперёд, задние — назад
    const k = Math.sin(ph)
    fl = fr = -0.9 + k * 0.6
    bl = br = 0.9 + k * 0.6
  } else if (d.gait === 'jump') {
    fl = fr = -1.1
    bl = br = 0.5
  } else {
    const k = Math.sin(ph) * 0.42 * (d.moving ?? 1)
    fl = k
    br = k
    fr = -k
    bl = -k
  }
  joint(ctx, 0, 0, d.body || 0, () => {
    joint(ctx, -3.6, -7, bl, () => put(ctx, s.leg, 1, 0, 0.85))
    joint(ctx, 3.4, -7, fl, () => put(ctx, s.leg, 1, 0, 0.85))
    put(ctx, s.tail, 7.4, 11.6)
    put(ctx, s.body, 5.5, 11.5)
    joint(ctx, -4.2, -7, br, () => put(ctx, s.leg, 1, 0))
    joint(ctx, 2.8, -7, fr, () => put(ctx, s.leg, 1, 0))
    // шея и голова: «пасётся» — шея вниз, «смотрит в небо» — вверх
    joint(ctx, 4.6, -10, d.neck || 0, () => {
      put(ctx, s.neck, 1, 5)
      joint(ctx, 1.6, -4.2, d.head || 0, () => {
        if (d.front) {
          joint(ctx, -1.2, -3.2, -0.35, () => put(ctx, s.antler, 1, 5))
          joint(ctx, 1.6, -3.2, 0.35, () => joint(ctx, 0, 0, 0, () => put(ctx, s.antler, 1, 5), -1, 1))
          put(ctx, s.headFront, 3, 3)
        } else {
          joint(ctx, 0, -2.6, -0.15, () => put(ctx, s.antler, 1, 5))
          put(ctx, s.head, 1, 3)
        }
      })
    })
  })
}

// ─── Дед Мороз на санях ───
// маршруты саней (доли ширины и высоты окна); dir — куда летят, bank — насколько наклоняются по ходу
const ROUTES = {
  // дуга: слева над логотипом, вниз к середине, вверх в правый угол
  arc: { dir: 1, dur: 12.5, bank: 0.55, w: 4, drops: [0.4], pts: [[-0.18, 0.37], [0.04, 0.34], [0.3, 0.39], [0.56, 0.52], [0.78, 0.43], [0.93, 0.24], [1.22, 0.08]] },
  // высоко над всем, справа налево
  high: { dir: -1, dur: 10, bank: 0.5, w: 3, drops: [0.55], pts: [[1.2, 0.13], [0.9, 0.1], [0.62, 0.16], [0.34, 0.11], [0.05, 0.17], [-0.25, 0.12]] },
  // пике: сверху почти к самой нижней панели и снова вверх
  swoop: { dir: 1, dur: 11, bank: 0.65, w: 3, drops: [0.5], pts: [[-0.2, 0.06], [0.12, 0.14], [0.36, 0.58], [0.52, 0.68], [0.68, 0.58], [0.9, 0.22], [1.22, 0.04]] },
  // мёртвая петля — из саней сыплются подарки
  loop: { dir: -1, dur: 13, bank: 1, w: 2, drops: [0.42, 0.47, 0.52], pts: [[1.22,0.16],[0.88,0.3],[0.66,0.46],[0.44,0.43],[0.415,0.31],[0.44,0.19],[0.5,0.14],[0.56,0.19],[0.585,0.31],[0.56,0.43],[0.34,0.47],[0.1,0.4],[-0.25,0.3]] }
}
const pickRoute = () => {
  const names = Object.keys(ROUTES)
  let r = Math.random() * names.reduce((a, n) => a + ROUTES[n].w, 0)
  for (const n of names) if ((r -= ROUTES[n].w) <= 0) return n
  return 'arc'
}

/**
 * Сани с упряжкой из четырёх оленей пролетают по небу дугой: слева над логотипом, вниз к середине,
 * вверх в правый угол. Дед Мороз машет рукой, за санями — искры, по пути роняет подарок.
 */
export function sleigh(scene, opt) {
  const R = ROUTES[opt] || ROUTES[pickRoute()]
  const DUR = R.dur
  const PATH = R.pts
  let lastA = null
  let unwrapped = 0
  let t = 0
  let done = false
  let spark = 0
  let dropped = 0
  const gifts = []
  const pos = (u) => {
    const [fx, fy] = catmull(PATH, u)
    return [fx * scene.W, fy * scene.H]
  }
  const st = { x: 0, y: 0, rot: 0, dir: R.dir }
  scene.sleigh = st

  return {
    get done() {
      return done
    },
    update(dt) {
      t += dt
      const u = t / DUR
      const [x, y] = pos(u)
      const [x2, y2] = pos(u + 0.01)
      st.x = x
      st.y = y
      // угол движения без скачков через ±π (иначе в петле сани «перевернутся» рывком)
      const a = Math.atan2(y2 - y, x2 - x)
      if (lastA === null) unwrapped = a
      else {
        let d = a - lastA
        while (d > Math.PI) d -= Math.PI * 2
        while (d < -Math.PI) d += Math.PI * 2
        unwrapped += d
      }
      lastA = a
      st.rot = (R.dir > 0 ? unwrapped : unwrapped - Math.PI * Math.sign(unwrapped || 1)) * R.bank
      st.wave = Math.sin(t * 9) * 0.45
      spark += dt
      while (spark > 0.035) {
        spark -= 0.035
        scene.particles.sparkle(x - R.dir * 8 * scene.P * 1.1 + (Math.random() - 0.5) * 10, y + 5 + (Math.random() - 0.5) * 8)
      }
      while (dropped < R.drops.length && u > R.drops[dropped]) {
        dropped++
        gifts.push({ x, y: y + 6, vx: R.dir * (40 + Math.random() * 50), vy: -40 - Math.random() * 40, rot: 0, vr: (Math.random() - 0.5) * 9, kind: (Math.random() * 4) | 0, landed: 0 })
      }
      for (const g of gifts) {
        if (g.landed) {
          g.landed += dt
          if (g.landed > 2.6 && !g.gone) {
            g.gone = true
            for (let i = 0; i < 14; i++) scene.particles.sparkle(g.x + (Math.random() - 0.5) * 16, g.y - 8 - Math.random() * 10)
          }
          continue
        }
        g.vy += 340 * dt
        g.x += g.vx * dt
        g.y += g.vy * dt
        g.rot += g.vr * dt
        if (g.y >= scene.ground - 2) {
          if (Math.abs(g.vy) > 120) {
            g.y = scene.ground - 2
            g.vy *= -0.35
            g.vr *= 0.5
            scene.particles.splash(g.x, scene.ground, 8, 0.5)
          } else {
            g.y = scene.ground - 2
            g.landed = 0.001
            g.rot = Math.round(g.rot / (Math.PI / 2)) * (Math.PI / 2)
          }
        }
      }
      if (u > 1 && gifts.every((g) => g.gone)) {
        done = true
        if (scene.sleigh === st) scene.sleigh = null
      }
    },
    draw(ctx) {
      const s = sprites()
      const P = scene.P * 1.1
      const u = t / DUR
      if (u <= 1.02) {
        ctx.save()
        ctx.translate(st.x, st.y)
        ctx.rotate(st.rot)
        ctx.scale(P * R.dir, P)
        // упряжка: две пары оленей, у каждого своя фаза галопа
        const team = [
          [36, -9, 0.0, true],
          [22, -8, 0.9, true],
          [38, -5, 0.5, false],
          [24, -4, 1.4, false]
        ]
        // поводья — от саней к груди каждого оленя
        ctx.strokeStyle = 'rgba(255,208,90,0.85)'
        ctx.lineWidth = 0.35
        for (const [dx, dy] of team) {
          ctx.beginPath()
          ctx.moveTo(16, -5)
          ctx.quadraticCurveTo((16 + dx) / 2, dy + 4, dx + 4, dy - 9)
          ctx.stroke()
        }
        for (const [dx, dy, ph, far] of team) {
          const bob = Math.sin(t * 9 + ph * 2) * 0.8
          joint(ctx, dx, dy + bob, Math.sin(t * 9 + ph * 2) * 0.05, () =>
            drawDeer(ctx, { gait: 'fly', phase: t * 9 + ph * 2, neck: -0.25, head: 0.1 }, far)
          )
        }
        // сани, мешок, Дед Мороз
        joint(ctx, 0, 0, 0, () => {
          put(ctx, s.sack, 5, 13)
          // Дед Мороз сидит, покачивается
          joint(ctx, 8, -7 + Math.sin(t * 9) * 0.25, 0, () => {
            joint(ctx, -1.5, -4, 0.3, () => put(ctx, s.santaArm, 1, 0))
            put(ctx, s.coat, 3, 5)
            joint(ctx, 0.3, -5, Math.sin(t * 4.5) * 0.05, () => {
              put(ctx, s.santaHead, 2.5, 6)
              joint(ctx, -0.2, -6, -0.15 + Math.sin(t * 9) * 0.06, () => put(ctx, s.hat, 2.5, 4))
            })
            // машет рукой
            joint(ctx, 2.5, -4, -2.75 + st.wave, () => put(ctx, s.santaArm, 1, 0))
          })
          put(ctx, s.sleigh, 9, 6)
        })
        ctx.restore()
      }
      for (const g of gifts) {
        if (g.gone) continue
        ctx.save()
        ctx.translate(g.x, g.y)
        ctx.rotate(g.rot)
        ctx.scale(scene.P * 1.1, scene.P * 1.1)
        put(ctx, s.gift[g.kind], 2.5, 5)
        ctx.restore()
      }
    }
  }
}

/**
 * Два оленя приходят справа, пасутся, вскидывают головы к небу — пролетает Дед Мороз;
 * олени подпрыгивают от радости и убегают за санями.
 */
export function reindeer(scene) {
  const W = scene.W
  const a = { x: W + 50, phase: 0, moving: 1, dir: -1, neck: 0, head: 0, body: 0, y: 0 }
  const b = { x: W + 110, phase: 1.3, moving: 1, dir: -1, neck: 0, head: 0, body: 0, y: 0 }
  const stopA = W * (0.64 + Math.random() * 0.04)
  const stopB = stopA + W * 0.09
  let t = 0
  let done = false
  let called = false
  let calledAt = 0
  const st = {}

  return {
    get done() {
      return done
    },
    update(dt) {
      t += dt
      for (const [d, stop] of [
        [a, stopA],
        [b, stopB]
      ]) {
        if (!d.arrived) {
          d.x -= 75 * dt
          d.phase += dt * 8
          if (d.x <= stop) d.arrived = t
        }
      }
      const both = a.arrived && b.arrived
      if (both && !called) {
        called = true
        calledAt = t
      }
      const tt = called ? t - calledAt : 0
      for (const d of [a, b]) {
        if (!d.arrived) continue
        d.moving = spring(d, 'mv', 0, dt, 12, 0.6)
        if (tt < 2.2) {
          // пасутся: шея к снегу, жуют
          d.neck = spring(d, 'nk', 1.15, dt, 8, 0.7)
          d.head = Math.sin(t * 14 + d.phase) * 0.06
        }
      }
      if (called && tt >= 2.2) {
        // зовём сани (если небо свободно)
        if (!st.sky) {
          st.sky = true
          if (!scene.skyBusy) scene.spawnSky?.('sleigh')
        }
        const sl = scene.sleigh
        for (const d of [a, b]) {
          if (d.leaving) continue
          // поднимают головы и следят за санями
          let target = -0.55
          if (sl) {
            const dx = (sl.x - d.x) * -d.dir
            target = Math.max(-1.1, Math.min(0.2, Math.atan2(scene.ground - sl.y, dx) * -0.9 + 0.2))
          }
          d.neck = spring(d, 'nk', target, dt, 8, 0.7)
          d.head = spring(d, 'hd', -0.2, dt)
          // сани над ними — прыгают от радости
          const near = sl && Math.abs(sl.x - d.x) < W * 0.22
          if (near && !d.jumpAt) d.jumpAt = t
          if (d.jumpAt) {
            const j = (t - d.jumpAt) / 0.55
            if (j < 2) {
              const u = j % 1
              d.y = -Math.sin(Math.PI * u) * 6
              d.gait = 'jump'
              d.body = -0.35 * Math.sin(Math.PI * u)
            } else {
              d.y = 0
              d.gait = 'walk'
              d.body = 0
              d.leaving = true
              d.dir = scene.sleigh?.dir || 1 // разворачиваются и бегут за санями
            }
          }
        }
        if (!scene.sleigh && tt > 4 && !a.leaving) for (const d of [a, b]) (d.leaving = true), (d.dir = 1)
      }
      for (const d of [a, b]) {
        if (!d.leaving) continue
        d.moving = 1.3
        d.x += 95 * dt * d.dir
        d.phase += dt * 12
        d.neck = spring(d, 'nk', -0.15, dt)
        d.y = -Math.abs(Math.sin(d.phase * 0.5)) * 2.5
      }
      const gone = (d) => d.x > W + 80 || d.x < -80
      if (a.leaving && b.leaving && gone(a) && gone(b)) done = true
    },
    draw(ctx) {
      for (const [d, far] of [
        [b, true],
        [a, false]
      ]) {
        const P = scene.P * (far ? 0.9 : 1)
        ctx.save()
        ctx.translate(d.x, scene.ground + d.y * scene.P - (far ? 2 : 0))
        ctx.scale(P * d.dir, P)
        ctx.fillStyle = 'rgba(20,40,70,0.22)'
        ctx.fillRect(-6, -0.4, 12, 0.8)
        drawDeer(ctx, d, far)
        ctx.restore()
      }
    }
  }
}
