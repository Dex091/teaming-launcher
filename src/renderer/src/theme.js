import { t } from '../../shared/i18n/index.js'

/*
 * Оформления лаунчера. Цвета интерфейса — CSS-переменные в styles.css ([data-theme=…]),
 * фон из точек берёт палитру отсюда, снег и гирлянда рисуются только в новогоднем.
 */
export const THEMES = [
  { id: 'newyear', name: t('Новогоднее'), swatch: ['#071226', '#ff3b4f', '#ffcf5a', '#e8f6ff'] },
  { id: 'gold', name: t('Чёрное золото'), swatch: ['#050403', '#8a5a12', '#d4a64a', '#f5e6b8'] },
  { id: 'classic', name: t('Классическое'), swatch: ['#000000', '#ff6a3d', '#ff5a7a', '#7b61ff'] },
  { id: 'nothing', name: 'Nothing', swatch: ['#000000', '#333333', '#e8e8e8', '#d71921'] }
]
export const DEFAULT_THEME = 'newyear'

/** Палитра фона из точек: от тёмного к яркому (4 цвета, rgb 0..1). */
export const DOT_PALETTES = {
  classic: [[0.14, 0.07, 0.5], [0.42, 0.3, 1], [1, 0.3, 0.82], [1, 0.42, 0.1]],
  newyear: [[0.03, 0.12, 0.34], [0.12, 0.42, 0.95], [0.16, 0.82, 0.86], [0.72, 1, 0.95]], // ночь → синий → бирюза → ледяной (как северное сияние)
  nothing: [[0.06, 0.06, 0.06], [0.16, 0.16, 0.16], [0.32, 0.32, 0.32], [0.55, 0.55, 0.55]], // монохром, точки фоном — приглушённо
  gold: [[0.07, 0.045, 0.015], [0.42, 0.27, 0.07], [0.83, 0.63, 0.26], [1, 0.9, 0.66]]
}

export const themeOf = (id) => (THEMES.some((x) => x.id === id) ? id : DEFAULT_THEME)

export function currentTheme() {
  return themeOf(document.documentElement.dataset.theme)
}

/** Включить оформление сразу (без перезапуска) и запомнить — чтобы окно открывалось уже в нём. */
export function applyTheme(id) {
  const th = themeOf(id)
  document.documentElement.dataset.theme = th
  try {
    localStorage.setItem('teaming-theme', th)
  } catch {}
  return th
}

export function savedTheme() {
  try {
    return themeOf(localStorage.getItem('teaming-theme'))
  } catch {
    return DEFAULT_THEME
  }
}
