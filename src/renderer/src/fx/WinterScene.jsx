import { useEffect, useRef } from 'react'
import { frameGate } from './frameGate.js'
import { Particles } from './winter/engine.js'
import { rabbit } from './winter/rabbit.js'
import { bears } from './winter/bear.js'
import { snowGolem, ironGolem } from './winter/golems.js'
import { reindeer, sleigh } from './winter/reindeer.js'
import { fox } from './winter/fox.js'
import { owl, fireworks } from './winter/sky.js'
import { rabbits } from './winter/rabbit.js'

/*
 * Новогодняя сцена на главной: изредка над нижней панелью проходят зимние звери,
 * а по небу пролетает Дед Мороз на санях. Пока ничего не происходит — сцена не рисует вообще.
 */
const BOTTOM = { rabbit, rabbits, fox, bears, snowGolem, ironGolem, reindeer }
const SKY = { sleigh, owl, fireworks }
// как часто какое небесное событие (сова — только если на экране есть карточка сервера)
const SKY_WEIGHT = { sleigh: 5, fireworks: 2, owl: 3 }

export default function WinterScene({ active }) {
  const ref = useRef(null)
  const activeRef = useRef(active)
  activeRef.current = active

  useEffect(() => {
    const c = ref.current
    const ctx = c.getContext('2d')
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const scene = { W: 0, H: 0, ground: 0, P: 3, particles: new Particles(), actors: [], skyBusy: false, bottomBusy: false }
    let dpr = 1
    let clear = true
    let last = performance.now()
    // первые сценки — вскоре после открытия, дальше — изредка
    let nextBottom = 9 + Math.random() * 6
    let nextSky = 28 + Math.random() * 10
    let clock = 0
    let lastBottom = ''

    const measure = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1)
      scene.W = window.innerWidth
      scene.H = window.innerHeight
      const pb = document.querySelector('.playbar')?.getBoundingClientRect()
      scene.ground = pb ? pb.top + 2 : scene.H - 96
      scene.P = Math.max(2.4, Math.min(5, (scene.H / 760) * 3.2))
      c.width = Math.round(scene.W * dpr)
      c.height = Math.round(scene.H * dpr)
      clear = true
    }

    // name@вариант — например sleigh@loop (маршрут) или snowGolem@screen
    const spawn = (kind, spec) => {
      const [name, opt] = String(spec).split('@')
      const table = kind === 'sky' ? SKY : BOTTOM
      const make = table[name]
      if (!make) return null
      const a = make(scene, opt)
      a.kind = kind
      scene.actors.push(a)
      if (kind === 'sky') scene.skyBusy = true
      else scene.bottomBusy = true
      return a
    }
    // эффекты поверх (клякса снежка на экране, подарки): не занимают ни низ, ни небо
    scene.addFx = (fx) => {
      fx.kind = 'fx'
      scene.actors.push(fx)
    }
    scene.card = () => document.querySelector('.server')?.getBoundingClientRect() || null
    const pickSky = () => {
      const names = Object.keys(SKY).filter((n) => n !== 'owl' || scene.card())
      let r = Math.random() * names.reduce((a, n) => a + (SKY_WEIGHT[n] || 1), 0)
      for (const n of names) if ((r -= SKY_WEIGHT[n] || 1) <= 0) return n
      return names[0]
    }
    scene.spawnSky = (name) => ((nextSky = Math.max(nextSky, clock + 120)), spawn('sky', name))
    const pickBottom = () => {
      const names = Object.keys(BOTTOM).filter((n) => n !== lastBottom || Object.keys(BOTTOM).length === 1)
      lastBottom = names[(Math.random() * names.length) | 0]
      return lastBottom
    }

    const step = (dt) => {
      if (activeRef.current && !reduce && !scene.frozen) {
        clock += dt
        if (!scene.bottomBusy && clock > nextBottom) {
          spawn('bottom', pickBottom())
          nextBottom = clock + 40 + Math.random() * 40
        }
        if (!scene.skyBusy && clock > nextSky && Object.keys(SKY).length) {
          spawn('sky', pickSky())
          nextSky = clock + 130 + Math.random() * 80
        }
      }
      for (const a of scene.actors) a.update(dt)
      scene.particles.update(dt)
      for (const a of scene.actors) {
        if (!a.done) continue
        if (a.kind === 'sky') scene.skyBusy = false
        if (a.kind === 'bottom') scene.bottomBusy = false
      }
      scene.actors = scene.actors.filter((a) => !a.done)
    }
    const render = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, scene.W, scene.H)
      ctx.imageSmoothingEnabled = true
      for (const a of scene.actors) a.draw(ctx)
      scene.particles.draw(ctx)
    }

    const gate = frameGate('зимняя сцена')
    let raf = 0
    const frame = (now) => {
      raf = requestAnimationFrame(frame)
      if (!gate(now) || scene.frozen) return
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      if (!activeRef.current && !scene.actors.length && !scene.particles.list.length) {
        if (clear) ctx.clearRect(0, 0, c.width, c.height), (clear = false)
        return
      }
      const idle = !scene.actors.length && !scene.particles.list.length
      if (idle) {
        // никого нет — только тикают часы расписания, ничего не рисуем
        step(dt)
        if (clear) ctx.clearRect(0, 0, c.width, c.height), (clear = false)
        return
      }
      clear = true
      gate.run(() => {
        step(dt)
        render()
      })
    }
    measure()
    window.addEventListener('resize', measure)
    const ro = new ResizeObserver(measure)
    const pb = document.querySelector('.playbar')
    if (pb) ro.observe(pb)
    raf = requestAnimationFrame(frame)

    // отладка: запустить сценку сейчас или нарисовать её кадр в момент t (для снимков)
    window.__debug = {
      ...(window.__debug || {}),
      winter: {
        play: (kind, name) => (measure(), (scene.frozen = false), spawn(kind, name), true),
        seek: (kind, name, t) => {
          measure()
          scene.frozen = true
          scene.actors = []
          scene.particles.list = []
          scene.skyBusy = scene.bottomBusy = false
          scene.sleigh = null
          spawn(kind, name)
          for (let i = 0; i < t * 60; i++) step(1 / 60)
          render()
          return scene.actors.length
        },
        names: () => ({ bottom: Object.keys(BOTTOM), sky: Object.keys(SKY) })
      }
    }
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', measure)
      ro.disconnect()
    }
  }, [])

  return <canvas ref={ref} className="winter" aria-hidden="true" />
}
