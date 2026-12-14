import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { SIZE, parts, faces } from './uv.js'
import { frameGate } from '../fx/frameGate.js'
import { currentTheme } from '../theme.js'

// порядок граней BoxGeometry: +x, -x, +y, -y, +z, -z.
// Персонаж смотрит на +z, поэтому его «правая» сторона — это -x.
const ORDER = ['left', 'right', 'top', 'bottom', 'front', 'back']
// затенение граней как в самой игре: верх светлее, низ темнее — чёткие пиксели без бликов
const SHADE = { left: 0.8, right: 0.8, top: 1, bottom: 0.55, front: 0.94, back: 0.72 }
// чуть «поджимаем» UV внутрь каждого пикселя — иначе на краях граней подтекают соседние пиксели (линии вокруг модели)
const EPS = 0.02 / SIZE

function boxGeometry(sx, sy, sz, rects, tw = SIZE, th = SIZE) {
  const geo = new THREE.BoxGeometry(sx, sy, sz)
  const uv = geo.attributes.uv
  const col = new Float32Array(uv.count * 3)
  ORDER.forEach((name, f) => {
    const [x, y, w, h] = rects[name]
    const u0 = x / tw + EPS
    const u1 = (x + w) / tw - EPS
    const v0 = 1 - y / th - EPS * (tw / th)
    const v1 = 1 - (y + h) / th + EPS * (tw / th)
    const q = [
      [u0, v0],
      [u1, v0],
      [u0, v1],
      [u1, v1]
    ]
    for (let i = 0; i < 4; i++) {
      uv.setXY(f * 4 + i, ...q[i])
      col.set([SHADE[name], SHADE[name], SHADE[name]], (f * 4 + i) * 3)
    }
  })
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  return geo
}

/** Мягкое пятно-тень под ногами. */
function shadowTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const x = c.getContext('2d')
  const g = x.createRadialGradient(64, 64, 4, 64, 64, 64)
  g.addColorStop(0, 'rgba(0,0,0,0.55)')
  g.addColorStop(0.55, 'rgba(0,0,0,0.22)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  x.fillStyle = g
  x.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(c)
}

/** Светящееся кольцо-подиум. */
function ringTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const x = c.getContext('2d')
  const g = x.createRadialGradient(128, 128, 70, 128, 128, 128)
  g.addColorStop(0, 'rgba(255,122,69,0)')
  g.addColorStop(0.78, 'rgba(255,110,90,0.28)')
  g.addColorStop(0.86, 'rgba(190,100,255,0.5)')
  g.addColorStop(1, 'rgba(120,80,255,0)')
  x.fillStyle = g
  x.fillRect(0, 0, 256, 256)
  return new THREE.CanvasTexture(c)
}

/**
 * 3D-модель скина. Тянуть мышью — вращать (с инерцией), колесо — приблизить, двойной клик — сбросить вид.
 * С инструментом рисования мышь по модели рисует: onStroke(x, y, phase) в пикселях текстуры,
 * а пиксель под курсором подсвечивается цветом кисти.
 */
export default function SkinViewer({ canvas, capeCanvas = null, cape = false, slim, version, overlay = true, layer = 'base', paint = false, pose = 'stand', color = '#ffffff', eraser = false, size = 1, onStroke }) {
  const host = useRef(null)
  const api = useRef({})
  const props = useRef({})
  props.current = { overlay, layer, paint, onStroke, pose, color, eraser, cape, size }

  // сцена — один раз на холст
  useEffect(() => {
    const el = host.current
    // без MSAA: он берёт цвет за краем грани и даёт «точки» в воздухе вокруг второго слоя.
    // Гладкие края даёт рендер в повышенном разрешении (суперсэмплинг), браузер сам уменьшает картинку.
    const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true })
    renderer.setPixelRatio(Math.min(3, Math.max(2, (window.devicePixelRatio || 1) * 1.5)))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    el.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(30, 1, 1, 500)

    const texture = new THREE.CanvasTexture(canvas)
    texture.magFilter = THREE.NearestFilter
    texture.minFilter = THREE.NearestFilter
    texture.colorSpace = THREE.SRGBColorSpace
    texture.generateMipmaps = false
    // плащ — отдельная текстура 64×32, как у настоящих плащей Minecraft
    const capeTex = new THREE.CanvasTexture(capeCanvas || document.createElement('canvas'))
    capeTex.magFilter = THREE.NearestFilter
    capeTex.minFilter = THREE.NearestFilter
    capeTex.colorSpace = THREE.SRGBColorSpace
    capeTex.generateMipmaps = false

    // подиум и тень
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(34, 34), new THREE.MeshBasicMaterial({ map: ringTexture(), transparent: true, depthWrite: false }))
    ring.rotation.x = -Math.PI / 2
    ring.position.y = -0.05
    ring.visible = currentTheme() !== 'nothing' // в Nothing без свечения
    scene.add(ring)
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(18, 12), new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }))
    shadow.rotation.x = -Math.PI / 2
    shadow.position.y = 0.02
    scene.add(shadow)

    const root = new THREE.Group()
    scene.add(root)

    // подсветка пикселя под кистью
    const hlFill = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthTest: true, side: THREE.DoubleSide }))
    const hlEdge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(1, 1)), new THREE.LineBasicMaterial({ color: 0xffffff }))
    const hl = new THREE.Group()
    hl.add(hlFill, hlEdge)
    hl.visible = false
    scene.add(hl)

    const view = { yaw: -0.55, pitch: 0.1, dist: 74, vYaw: 0, vPitch: 0, tDist: 74, dirty: true }
    let raf = 0

    const resize = () => {
      const w = el.clientWidth || 1
      const h = el.clientHeight || 1
      renderer.setSize(w, h)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      view.dirty = true
    }
    const ro = new ResizeObserver(resize)
    ro.observe(el)
    resize()

    const t0 = performance.now()
    let dragging = false
    const gate = frameGate('3d-скин')
    const frame = (now) => {
      raf = requestAnimationFrame(frame)
      if (gate(now)) gate.run(draw)
    }
    const draw = () => {
      const t = (performance.now() - t0) / 1000
      // инерция вращения и плавный зум
      if (!dragging && (Math.abs(view.vYaw) > 1e-4 || Math.abs(view.vPitch) > 1e-4)) {
        view.yaw += view.vYaw
        view.pitch = Math.max(-0.9, Math.min(0.9, view.pitch + view.vPitch))
        view.vYaw *= 0.92
        view.vPitch *= 0.92
      }
      view.dist += (view.tDist - view.dist) * 0.18
      // живая поза: дыхание и лёгкое покачивание рук; ходьба — по кнопке
      const walking = props.current.pose === 'walk'
      // с кистью модель стоит неподвижно — иначе пиксель уезжает из-под курсора
      const still = props.current.paint && !walking
      const swing = walking ? Math.sin(t * 5) * 0.65 : 0
      const sway = walking || still ? 0 : Math.sin(t * 1.6) * 0.035
      for (const m of root.children) {
        const id = m.userData.id
        const s = { rarm: swing + sway, larm: -swing - sway, rleg: -swing, lleg: swing }[id] || 0
        m.rotation.x = s
        if (id === 'rarm') m.rotation.z = -0.06 - sway
        if (id === 'larm') m.rotation.z = 0.06 + sway
        if (id === 'head') m.rotation.x = walking ? Math.sin(t * 5) * 0.04 : still ? 0 : Math.sin(t * 0.8) * 0.03
      }
      root.position.y = walking ? Math.abs(Math.sin(t * 5)) * 0.6 : still ? 0 : Math.sin(t * 1.6) * 0.12
      // плащ отклоняется назад и колышется: сильнее при ходьбе, как в игре
      const capePivot = root.children.find((m) => m.userData.id === 'cape')
      if (capePivot) capePivot.rotation.x = walking ? 0.42 + Math.sin(t * 5 * 2) * 0.08 : still ? 0.1 : 0.1 + Math.sin(t * 1.3) * 0.025
      // чем ближе камера, тем выше точка взгляда — при приближении в кадре лицо, а не пояс
      const ty = 16 + Math.max(0, Math.min(1, (74 - view.dist) / 38)) * 9
      camera.position.set(Math.sin(view.yaw) * Math.cos(view.pitch) * view.dist, ty + Math.sin(view.pitch) * view.dist, Math.cos(view.yaw) * Math.cos(view.pitch) * view.dist)
      camera.lookAt(0, ty, 0)
      root.updateMatrixWorld(true)
      if (hl.visible) placeHL()
      renderer.render(scene, camera)
    }
    raf = requestAnimationFrame(frame)

    // попадание мышью: пиксель текстуры + центр пикселя на поверхности (для подсветки)
    const ray = new THREE.Raycaster()
    const ndc = new THREE.Vector2()
    const hit = (e) => {
      const r = renderer.domElement.getBoundingClientRect()
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      ray.setFromCamera(ndc, camera)
      const lay = props.current.layer
      const meshes = []
      // «Второй слой» — рисуем только по нему (можно и по прозрачным местам, чтобы добавить пиксели);
      // «Основной» — рисуем по тому, что видно: непрозрачный пиксель второго слоя, иначе основной под ним
      root.traverse((o) => o.isMesh && o.visible && (o.userData.cape ? props.current.cape : lay === 'overlay' ? o.userData.overlay : o.userData.overlay !== null) && meshes.push(o))
      for (const h of ray.intersectObjects(meshes, false)) {
        const res = resolve(h, lay)
        if (res) return res
      }
      return null
    }
    const texCtx = (c) => c && c.getContext('2d', { willReadFrequently: true })
    const alphaAt = (target, x, y) => {
      if (target === 'cape') {
        const c = capeCanvas
        const k = c ? c.width / 64 : 1
        return c ? texCtx(c).getImageData(Math.floor((x + 0.5) * k), Math.floor((y + 0.5) * k), 1, 1).data[3] : 0
      }
      return texCtx(canvas).getImageData(x, y, 1, 1).data[3]
    }
    const resolve = (h, lay) => {
      const ud = h.object.userData
      // грань — по нормали: у меша с одним материалом three.js всегда отдаёт materialIndex 0,
      // из-за этого пиксель «прижимался» к левой грани и кисть рисовала не там, где курсор
      const nn = h.face.normal
      const face = Math.abs(nn.x) > 0.5 ? (nn.x > 0 ? 'left' : 'right') : Math.abs(nn.y) > 0.5 ? (nn.y > 0 ? 'top' : 'bottom') : nn.z > 0 ? 'front' : 'back'
      const rect = ud.rects[face]
      const tw = ud.tw || SIZE
      const th = ud.th || SIZE
      let x = Math.floor(h.uv.x * tw)
      let y = Math.floor((1 - h.uv.y) * th)
      x = Math.min(rect[0] + rect[2] - 1, Math.max(rect[0], x))
      y = Math.min(rect[1] + rect[3] - 1, Math.max(rect[1], y))
      // прозрачный пиксель второго слоя не видно — рисуем глубже, по основному
      if (ud.overlay && lay !== 'overlay' && alphaAt('skin', x, y) === 0) return null
      // центр пикселя в координатах детали
      const p = h.object.worldToLocal(h.point.clone())
      const n = h.face.normal
      const axes = ['x', 'y', 'z']
      const size = { x: ud.size[0], y: ud.size[1], z: ud.size[2] }
      const tex = { x: ud.tex[0], y: ud.tex[1], z: ud.tex[2] }
      const center = p.clone()
      for (const a of axes) {
        if (Math.abs(n[a]) > 0.5) {
          center[a] = Math.sign(n[a]) * (size[a] / 2 + 0.03)
          continue
        }
        const step = size[a] / tex[a]
        center[a] = (Math.min(tex[a] - 1, Math.floor((p[a] + size[a] / 2) / step)) + 0.5) * step - size[a] / 2
      }
      const step = size[axes.find((a) => Math.abs(n[a]) < 0.5)] / tex[axes.find((a) => Math.abs(n[a]) < 0.5)]
      const res = { px: [x, y], object: h.object, center, normal: n.clone(), step, target: ud.cape ? 'cape' : 'skin' }
      if (window.__debug) window.__debug.lastHit = { px: res.px, face, uv: [+h.uv.x.toFixed(4), +h.uv.y.toFixed(4)], ndc: [+ndc.x.toFixed(3), +ndc.y.toFixed(3)] }
      return res
    }
    // подсветка привязана к детали — едет вместе с анимацией позы
    let hlTarget = null
    const placeHL = () => {
      if (!hlTarget) return
      const { object, center, normal } = hlTarget
      hl.position.copy(object.localToWorld(center.clone()))
      hl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal.clone().transformDirection(object.matrixWorld))
    }
    const showHL = (hh) => {
      if (!hh) {
        hlTarget = null
        if (hl.visible) (hl.visible = false), (view.dirty = true)
        return
      }
      hlTarget = hh
      placeHL()
      hl.scale.setScalar(hh.step * (props.current.size || 1))
      hlFill.material.color.set(props.current.eraser ? '#ffffff' : props.current.color)
      hlFill.material.opacity = props.current.eraser ? 0.25 : 0.85
      hl.visible = true
    }

    let drag = null
    const down = (e) => {
      const hh = props.current.paint && e.button === 0 ? hit(e) : null
      if (hh) {
        drag = { mode: 'paint' }
        drag.target = hh.target
        props.current.onStroke?.(hh.px[0], hh.px[1], 'start', hh.target)
      } else {
        drag = { mode: 'rotate', x: e.clientX, y: e.clientY }
        dragging = true
        view.vYaw = view.vPitch = 0
      }
      renderer.domElement.setPointerCapture(e.pointerId)
    }
    const move = (e) => {
      const cv = renderer.domElement
      if (!drag) {
        const hh = props.current.paint ? hit(e) : null
        showHL(hh)
        cv.style.cursor = hh ? 'none' : 'grab'
        return
      }
      if (drag.mode === 'rotate') {
        const dx = (e.clientX - drag.x) * 0.01
        const dy = (e.clientY - drag.y) * 0.008
        view.yaw -= dx
        view.pitch = Math.max(-0.9, Math.min(0.9, view.pitch + dy))
        view.vYaw = -dx
        view.vPitch = dy
        drag.x = e.clientX
        drag.y = e.clientY
        cv.style.cursor = 'grabbing'
        showHL(null)
      } else {
        const hh = hit(e)
        // мазок не перескакивает со скина на плащ и обратно
        const ok = hh && hh.target === drag.target
        showHL(ok ? hh : null)
        if (ok) props.current.onStroke?.(hh.px[0], hh.px[1], 'move', hh.target)
      }
    }
    const up = () => {
      if (drag?.mode === 'paint') props.current.onStroke?.(0, 0, 'end', drag.target)
      dragging = false
      drag = null
    }
    const leave = () => showHL(null)
    const wheel = (e) => {
      e.preventDefault()
      view.tDist = Math.max(34, Math.min(130, view.tDist * (e.deltaY > 0 ? 1.1 : 0.9)))
    }
    const reset = () => {
      Object.assign(view, { yaw: -0.55, pitch: 0.1, tDist: 74, vYaw: 0, vPitch: 0 })
    }
    const cv = renderer.domElement
    cv.addEventListener('pointerdown', down)
    cv.addEventListener('pointermove', move)
    cv.addEventListener('pointerup', up)
    cv.addEventListener('pointercancel', up)
    cv.addEventListener('pointerleave', leave)
    cv.addEventListener('wheel', wheel, { passive: false })
    cv.addEventListener('dblclick', reset)
    cv.addEventListener('contextmenu', (e) => e.preventDefault())

    api.current = { root, texture, capeTex, view, reset }
    window.__debug = { ...(window.__debug || {}), skinView: (yaw, pitch, dist) => {
        Object.assign(view, { yaw, pitch, tDist: dist, dist, vYaw: 0, vPitch: 0 })
        draw() // сразу перерисовать — окно теста в фоне рисует редко
      } }
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      renderer.dispose()
      texture.dispose()
      capeTex.dispose()
      el.removeChild(renderer.domElement)
    }
  }, [canvas, capeCanvas])

  // модель — при смене типа рук
  useEffect(() => {
    const { root, texture } = api.current
    if (!root) return
    for (const m of [...root.children]) {
      root.remove(m)
      m.traverse((o) => o.isMesh && o.geometry.dispose())
    }
    const base = new THREE.MeshBasicMaterial({ map: texture, vertexColors: true, alphaTest: 0.5 })
    // второй слой: только «да/нет» прозрачность (без полупрозрачных ореолов), видно с обеих сторон, как в игре
    const over = new THREE.MeshBasicMaterial({ map: texture, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 })
    for (const p of parts(slim)) {
      const pivot = new THREE.Group()
      pivot.userData.id = p.id
      const limb = p.id !== 'head' && p.id !== 'body'
      // руки и ноги вращаются от плеча/бедра, голова — от шеи
      const pivotY = limb ? p.pos[1] + p.h / 2 - (p.id.endsWith('arm') ? 2 : 0) : p.id === 'head' ? 24 : p.pos[1]
      pivot.position.set(p.pos[0], pivotY, p.pos[2])
      const off = p.pos[1] - pivotY
      for (const [layerKey, k, mat] of [
        ['uv', 0, base],
        ['ov', p.id === 'head' ? 1 : 0.5, over]
      ]) {
        const rects = faces(p[layerKey], p.w, p.h, p.d)
        const size = [p.w + k, p.h + k, p.d + k]
        const m = new THREE.Mesh(boxGeometry(...size, rects), mat)
        m.position.y = off
        m.userData = { rects, overlay: layerKey === 'ov', size, tex: [p.w, p.h, p.d] }
        pivot.add(m)
      }
      root.add(pivot)
    }
    // плащ: коробка 10×16×1 с развёрткой от (0,0) на текстуре 64×32; висит от верха спины
    const { capeTex } = api.current
    const capePivot = new THREE.Group()
    capePivot.userData.id = 'cape'
    capePivot.position.set(0, 24, -2)
    const flip = new THREE.Group()
    flip.rotation.y = Math.PI // внешняя сторона плаща («перед» развёртки) смотрит назад
    const capeRects = faces([0, 0], 10, 16, 1)
    const capeMesh = new THREE.Mesh(
      boxGeometry(10, 16, 1, capeRects, 64, 32),
      new THREE.MeshBasicMaterial({ map: capeTex, vertexColors: true, alphaTest: 0.5 })
    )
    capeMesh.position.set(0, -8, 0.5)
    capeMesh.userData = { rects: capeRects, overlay: null, cape: true, size: [10, 16, 1], tex: [10, 16, 1], tw: 64, th: 32 }
    flip.add(capeMesh)
    capePivot.add(flip)
    capePivot.visible = !!props.current.cape
    root.add(capePivot)
  }, [slim, canvas, capeCanvas])

  // текстура и видимость второго слоя
  useEffect(() => {
    const { root, texture, capeTex } = api.current
    if (!root) return
    texture.needsUpdate = true
    capeTex.needsUpdate = true
    root.traverse((o) => o.isMesh && o.userData.overlay && (o.visible = overlay))
    const cp = root.children.find((m) => m.userData.id === 'cape')
    if (cp) cp.visible = !!cape
  }, [version, overlay, slim, cape])

  return <div className="skin3d" ref={host} />
}
