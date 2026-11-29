import { useEffect, useRef } from 'react'
import { NOISE } from './gl.js'
import { DOT_PALETTES, currentTheme } from '../theme.js'
import { frameGate } from './frameGate.js'

// Сколько облаков может жить одновременно: берём с запасом, след гаснет сам, а не обрезается
const WANT_SPLATS = 256
const FADE = 2.6 // сколько секунд живёт облако
const CELL = 7 // размер ячейки сетки точек в CSS-пикселях

/*
 * Фон рисуется в два прохода:
 *  1) «поле» — тяжёлый шум и облака считаются ОДИН раз на ячейку сетки (≈ в 50 раз меньше работы),
 *     результат пишется в маленькую текстуру: rgb — цвет точки, a — её размер;
 *  2) «точки» — на весь экран дёшево рисуются кружки по этой текстуре.
 */
const VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'

const FIELD = `precision highp float;
uniform vec2 uRes; uniform float uTime; uniform float uCell; uniform float uBoost;
uniform vec4 uSplats[__N__]; // x, y (0..1), возраст (сек), сила
uniform vec3 uPal[4]; // палитра оформления: от тёмного к яркому
${NOISE}
vec3 pal(float x){
  x = clamp(x, 0., 1.);
  vec3 a = uPal[0], b = uPal[1], c = uPal[2], d = uPal[3];
  if (x < .45) return mix(a, b, x/.45);
  if (x < .8) return mix(b, c, (x-.45)/.35);
  return mix(c, d, (x-.8)/.2);
}
void main(){
  vec2 ctr = gl_FragCoord.xy * uCell;          // центр ячейки в пикселях экрана
  float aspect = uRes.x / uRes.y;
  vec2 uv = ctr / uRes.y;

  float t = uTime * .04;
  vec2 q = vec2(fbm(uv*1.7 + vec2(0., t)), fbm(uv*1.7 + vec2(5.2, 1.3) - t));
  vec2 r = vec2(fbm(uv*1.7 + 2.8*q + vec2(1.7, 9.2) + t*1.3), fbm(uv*1.7 + 2.8*q + vec2(8.3, 2.8) - t));
  float f = fbm(uv*1.7 + 3.*r);

  float v = smoothstep(.48, .78, f);
  v *= mix(.4, 1., smoothstep(.05, .8, ctr.x/uRes.x));
  v = clamp(v * (1. + uBoost*.8), 0., 1.);

  float cloud = 0., hue = 0.;
  for (int i = 0; i < __N__; i++) {
    vec4 s = uSplats[i];
    if (s.w <= 0.) continue;
    float pw = fract(s.w);          // сила облака
    float seed = floor(s.w) * .0173; // постоянное «зерно» облака — рисунок края не прыгает
    float age = s.z;
    vec2 d = uv - vec2(s.x * aspect, s.y);
    float rad = (.03 + age * .13) * (.55 + .7 * pw);
    if (length(d) > rad * 2.2) continue;
    // край медленно «дышит», без резких перестроек
    float wob = noise(d*9. + vec2(seed*41.3, seed*17.9 + age*.22)) * .7 + noise(d*23. + seed*29.1) * .3 - .5;
    float dist = length(d) / rad + wob * .9;
    // плавное появление и затухание ровно до нуля к концу жизни (FADE сек)
    float lt = clamp(age / ${FADE.toFixed(2)}, 0., 1.);
    float life = (1. - smoothstep(0., 1., lt)) * smoothstep(0., .12, age);
    float c = smoothstep(1.25, .1, dist) * life * min(1., pw * 1.25);
    cloud += c;
    hue += c * (.55 + age * .35);
  }
  cloud = clamp(cloud, 0., 1.2);
  float tone = cloud > .001 ? hue / cloud : 0.;

  // облако и фон смешиваются плавно, без перескока «то облако, то фон»
  // облака приглушены: тот же рисунок и цвет, но без «вспышки» — не режут глаз на тёмном фоне
  float size = 1. - (1. - v) * (1. - min(cloud * .82, 1.));
  vec3 base = pal((f - .45) * 2.4 + r.y*.25) * (.45 + .8*v);
  vec3 cloudCol = pal(tone * .85 + r.x*.15) * (.4 + .32*cloud);
  vec3 col = mix(base, cloudCol, smoothstep(0., .7, cloud) * .85 * (1. - v * .35));
  gl_FragColor = vec4(min(col, vec3(1.)), clamp(size, 0., 1.));
}`

const DOTS = `precision highp float;
uniform sampler2D uField; uniform vec2 uGrid; uniform float uCell;
void main(){
  vec2 px = gl_FragCoord.xy;
  vec2 cell = floor(px / uCell);
  vec4 f = texture2D(uField, (cell + .5) / uGrid);
  vec2 ctr = (cell + .5) * uCell;
  float rad = uCell * .46 * sqrt(f.a);
  float d = length(px - ctr);
  float a = 1. - smoothstep(rad - .9, rad + .3, d);
  float dim = (1. - smoothstep(.4, 1.2, d)) * .055;
  gl_FragColor = vec4(f.rgb * a + vec3(dim), 1.);
}`

function program(gl, frag) {
  const sh = (type, src) => {
    const s = gl.createShader(type)
    gl.shaderSource(s, src)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s))
    return s
  }
  const p = gl.createProgram()
  gl.attachShader(p, sh(gl.VERTEX_SHADER, VS))
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, frag))
  gl.bindAttribLocation(p, 0, 'p')
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p))
  const locs = {}
  return { p, u: (n) => (n in locs ? locs[n] : (locs[n] = gl.getUniformLocation(p, n))) }
}

export default function DotField({ boost = 0 }) {
  const ref = useRef(null)
  const boostRef = useRef(boost)
  boostRef.current = boost

  useEffect(() => {
    const c = ref.current
    const gl = c.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'high-performance' })
    if (!gl) return
    // сколько uniform-векторов даёт видеокарта — столько облаков и берём (с запасом под остальное)
    const cap = Math.max(32, Math.min(WANT_SPLATS, gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS) - 16))
    let field, dots
    try {
      field = program(gl, FIELD.replaceAll('__N__', String(cap)))
      dots = program(gl, DOTS)
    } catch (e) {
      console.error(e)
      return
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)

    // маленькая текстура поля (одна texel на ячейку) + framebuffer
    const tex = gl.createTexture()
    const fbo = gl.createFramebuffer()
    let grid = [0, 0]
    const resize = (w, h, cell) => {
      if (c.width !== w || c.height !== h) {
        c.width = w
        c.height = h
      }
      const gw = Math.ceil(w / cell)
      const gh = Math.ceil(h / cell)
      if (gw === grid[0] && gh === grid[1]) return
      grid = [gw, gh]
      gl.bindTexture(gl.TEXTURE_2D, tex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gw, gh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      for (const [k, v] of [
        [gl.TEXTURE_MIN_FILTER, gl.NEAREST],
        [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
        [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]
      ])
        gl.texParameteri(gl.TEXTURE_2D, k, v)
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    }

    let raf = 0
    let b = 0
    const t0 = performance.now()
    // Клуб: вылетает из точки x0,y0 со скоростью vx,vy (доли экрана в секунду), тормозит и всплывает
    const splats = []
    let mouse = null
    let vel = { x: 0, y: 0 } // px/мс
    let trail = null
    let lastIdle = 0
    const DRAG = 1.7
    const add = (p) => {
      p.seed = 1 + Math.floor(Math.random() * 997)
      splats.push(p)
      if (splats.length > cap) splats.shift()
    }
    const puff = (now) => {
      const w = c.clientWidth || 1
      const h = c.clientHeight || 1
      const sp = Math.hypot(vel.x, vel.y)
      const ang = Math.atan2(vel.y, vel.x) + (Math.random() - 0.5) * 1.2
      const pxs = Math.min(sp, 3) * 110 + 70
      add({ x0: mouse.x, y0: mouse.y, vx: (Math.cos(ang) * pxs) / w, vy: (Math.sin(ang) * pxs) / h, rise: 0.012, born: now, power: Math.min(1, 0.6 + sp * 0.22) })
    }
    // события мыши только запоминают состояние — вся работа в кадре анимации
    let pending = null
    const move = (e) => {
      pending = { cx: e.clientX, cy: e.clientY, t: performance.now() }
    }
    const applyMove = () => {
      if (!pending) return
      const r = c.getBoundingClientRect()
      const x = (pending.cx - r.left) / r.width
      const y = 1 - (pending.cy - r.top) / r.height
      const now = pending.t
      pending = null
      if (mouse) {
        const dt = Math.max(8, now - mouse.t)
        const vx = ((x - mouse.x) * r.width) / dt
        const vy = ((y - mouse.y) * r.height) / dt
        vel = { x: vel.x + (vx - vel.x) * 0.35, y: vel.y + (vy - vel.y) * 0.35 }
      }
      // след: облако остаётся там, где прошёл курсор — каждые ~38px пути или 90 мс движения
      const moved = trail ? Math.hypot((x - trail.x) * r.width, (y - trail.y) * r.height) : Infinity
      // чем быстрее движение, тем реже и крупнее облака — длинный росчерк всё равно влезает в запас
      const speed = trail ? moved / Math.max(16, now - trail.t) : 0
      const spacing = Math.min(140, 38 + speed * 18)
      if (moved >= spacing || (moved > 2 && now - trail.t >= 90)) {
        if (trail) add({ x0: x, y0: y, vx: 0, vy: 0, rise: 0, born: now, power: Math.min(1, 0.45 + speed * 0.35) })
        trail = { x, y, t: now }
      }
      mouse = { x, y, t: now, over: true }
    }
    const leave = (e) => {
      if (!e.relatedTarget && mouse) mouse.over = false
    }
    window.addEventListener('mousemove', move, { passive: true })
    window.addEventListener('mouseout', leave)
    window.__debug = {
      ...(window.__debug || {}),
      splat: () => {
        const now = performance.now()
        mouse = { x: 0.35, y: 0.5, t: now, over: true }
        for (let i = 0; i < 4; i++) {
          vel = { x: Math.cos(i * 1.6) * 2, y: Math.sin(i * 1.6) * 2 }
          puff(now - i * 300)
        }
      },
      fps: null,
      one: () => add({ x0: 0.62, y0: 0.55, vx: 0, vy: 0, rise: 0, born: performance.now(), power: 1 })
    }

    const data = new Float32Array(cap * 4)
    let frames = 0
    let fpsT = performance.now()
    const gate = frameGate('фон')
    const frame = (t) => {
      raf = requestAnimationFrame(frame)
      if (gate(t)) gate.run(draw)
    }
    const draw = () => {
      const now = performance.now()
      applyMove()
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      const cell = CELL * dpr
      resize(Math.round(c.clientWidth * dpr), Math.round(c.clientHeight * dpr), cell)
      b += (boostRef.current - b) * 0.03

      if (mouse?.over && now - mouse.t > 450 && now - lastIdle > 1000) {
        // мышь стоит — из неё медленно поднимается «пар»
        add({ x0: mouse.x, y0: mouse.y, vx: ((Math.random() - 0.5) * 24) / (c.clientWidth || 1), vy: 30 / (c.clientHeight || 1), rise: 0.012, born: now, power: 0.3 })
        lastIdle = now
      }
      if (mouse && now - mouse.t > 120) vel = { x: vel.x * 0.9, y: vel.y * 0.9 }
      while (splats.length && now - splats[0].born > FADE * 1000) splats.shift() // к этому моменту яркость уже ровно 0
      data.fill(0)
      splats.forEach((p, i) => {
        const age = (now - p.born) / 1000
        const k = (1 - Math.exp(-DRAG * age)) / DRAG
        data.set([p.x0 + p.vx * k, p.y0 + p.vy * k + age * p.rise, age, p.seed + Math.min(p.power, 0.999)], i * 4)
      })

      // проход 1: поле в маленькую текстуру
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
      gl.viewport(0, 0, grid[0], grid[1])
      gl.useProgram(field.p)
      gl.uniform2f(field.u('uRes'), c.width, c.height)
      gl.uniform1f(field.u('uTime'), (now - t0) / 1000)
      gl.uniform1f(field.u('uCell'), cell)
      gl.uniform1f(field.u('uBoost'), b)
      gl.uniform4fv(field.u('uSplats[0]'), data)
      gl.uniform3fv(field.u('uPal[0]'), (DOT_PALETTES[currentTheme()] || DOT_PALETTES.classic).flat())
      gl.drawArrays(gl.TRIANGLES, 0, 6)

      // проход 2: точки на весь экран
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.viewport(0, 0, c.width, c.height)
      gl.useProgram(dots.p)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, tex)
      gl.uniform1i(dots.u('uField'), 0)
      gl.uniform2f(dots.u('uGrid'), grid[0], grid[1])
      gl.uniform1f(dots.u('uCell'), cell)
      gl.drawArrays(gl.TRIANGLES, 0, 6)

      frames++
      if (now - fpsT > 1000) {
        window.__debug.fps = Math.round((frames * 1000) / (now - fpsT))
        window.__debug.clouds = `${splats.length}/${cap}`
        frames = 0
        fpsT = now
      }
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseout', leave)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }, [])

  return <canvas ref={ref} className="dotfield" />
}
