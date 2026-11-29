/*
 * Общий «ограничитель кадров» для всех анимаций лаунчера (фон, снег, сияние, 3D-скин).
 * Без него каждая анимация рисует с частотой монитора — на 144/240 Гц это в 2–4 раза больше работы, чем нужно.
 *  • окно в фокусе — до 60 кадров/с;
 *  • окно не в фокусе (например, игра поверх) — 24 кадра/с;
 *  • окно свёрнуто, спрятано или идёт игра — не рисуем вообще.
 * Заодно считает, сколько времени каждая анимация тратит на кадр (для отладки: window.__debug.fx).
 */
const FOCUSED = 60
const BLURRED = 24

let focused = typeof document !== 'undefined' ? document.hasFocus() : true
let paused = false
/** Пока идёт игра — анимации лаунчера стоят: все ресурсы — Minecraft. */
export function setFxPaused(v) {
  paused = !!v
}
if (typeof window !== 'undefined') {
  window.addEventListener('focus', () => (focused = true))
  window.addEventListener('blur', () => (focused = false))
}

const stats = {}
if (typeof window !== 'undefined') {
  window.__debug = { ...(window.__debug || {}), fx: stats }
  // раз в секунду — итог: кадров/с и мс работы в секунду по каждой анимации
  setInterval(() => {
    for (const s of Object.values(stats)) {
      s.fps = s.frames
      s.msPerSec = +s.ms.toFixed(1)
      s.frames = 0
      s.ms = 0
    }
  }, 1000)
}

/** Ограничитель для одной анимации: gate(now) → true, если этот кадр пора рисовать. */
export function frameGate(name, maxFps = FOCUSED) {
  let last = 0
  const st = (stats[name] = { frames: 0, ms: 0, fps: 0, msPerSec: 0 })
  const gate = (now) => {
    if (document.hidden || paused) return false
    const fps = Math.min(maxFps, focused ? FOCUSED : BLURRED)
    // небольшой допуск, чтобы на 60 Гц не пропускать каждый второй кадр
    if (now - last < 1000 / fps - 2) return false
    last = now
    return true
  }
  /** Обернуть отрисовку: замер времени для статистики. */
  gate.run = (fn) => {
    const t = performance.now()
    fn()
    st.ms += performance.now() - t
    st.frames++
  }
  return gate
}
