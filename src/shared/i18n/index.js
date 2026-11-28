// Переводы интерфейса. Ключ — русская фраза (как в коде), значение — перевод.
// Нет перевода — показывается русский текст, поэтому новая фраза никогда не «ломает» экран.
// {0}, {1}… — подстановки: t('Модпак · {0}/{1}', [done, total]).
import en from './en.js'
import tr from './tr.js'
import fa from './fa.js'
import th from './th.js'
import de from './de.js'

export const LANGS = [
  { id: 'ru', name: 'Русский', game: 'ru_ru' },
  { id: 'en', name: 'English', game: 'en_us' },
  { id: 'tr', name: 'Türkçe', game: 'tr_tr' },
  { id: 'fa', name: 'فارسی', game: 'fa_ir', rtl: true },
  { id: 'th', name: 'ไทย', game: 'th_th' },
  { id: 'de', name: 'Deutsch', game: 'de_de' }
]
const DICTS = { en, tr, fa, th, de }

/** Язык по системе: если он из наших — он, иначе английский (русский — для русской системы). */
export function detectLang(locale = globalThis.navigator?.language) {
  const sys = String(locale || 'ru').slice(0, 2).toLowerCase()
  return LANGS.some((l) => l.id === sys) ? sys : 'en'
}

let current = (() => {
  try {
    const saved = globalThis.localStorage?.getItem('teaming-lang')
    if (saved && LANGS.some((l) => l.id === saved)) return saved
  } catch {}
  return globalThis.window ? detectLang() : 'ru'
})()

export const getLang = () => current
export const langInfo = (id = current) => LANGS.find((l) => l.id === id) || LANGS[0]

export function setLang(id) {
  if (!LANGS.some((l) => l.id === id)) return
  current = id
  try {
    globalThis.localStorage?.setItem('teaming-lang', id)
  } catch {}
}

export function t(key, args) {
  const dict = DICTS[current]
  let s = (dict && dict[key]) || key
  if (args) s = s.replace(/\{(\d+)\}/g, (m, i) => (args[i] !== undefined ? String(args[i]) : m))
  return s
}
