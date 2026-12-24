import { getLang } from '../../shared/i18n/index.js'

/*
 * «Что нового» — показывается один раз после обновления лаунчера.
 *
 * Как добавить версию: новая запись — В НАЧАЛО списка.
 *  • крупное обновление: { v, date, items: [{ icon, ru, en }, …] } — пункты коротко, по-человечески;
 *  • мелкое (правки, ошибки): { v, date, minor: true } — покажется одной строкой «Исправили ошибки и улучшили работу».
 * Текст: только ru и en — на остальных языках интерфейса окно показывается на английском.
 */
export const WHATS_NEW = [
  {
    v: '0.1.31',
    date: '2026-12-24',
    items: [
      { icon: '💾', ru: '«Закрыть игру» теперь закрывает Minecraft мягко: мир успевает сохраниться. Если игра зависла — нажмите ещё раз.', en: 'Close game now asks Minecraft to quit so your world gets saved. If the game is stuck, press again.' },
      { icon: '✈️', ru: 'Установленные сборки Fabric, Forge, NeoForge и Quilt запускаются без интернета.', en: 'Installed Fabric, Forge, NeoForge and Quilt profiles now start without internet.' },
      { icon: '🎨', ru: 'Несохранённый скин не пропадает, если уйти на другую вкладку.', en: 'An unsaved skin is no longer lost when you switch tabs.' },
      { icon: '🛠️', ru: 'Много исправлений: каталог модов, настройки, загрузка файлов. Лаунчер открывается быстрее.', en: 'Many fixes in the mod catalog, settings and downloads. The launcher opens faster.' }
    ]
  },
  { v: '0.1.30', date: '2026-12-14', items: [{ icon: '⚫', ru: 'Новое оформление «Nothing»: чёрно-белое, плоское, с точечным логотипом и одним красным акцентом. Включается в Настройках → Оформление.', en: 'New “Nothing” look: black and white, flat, with a dot-matrix logo and a single red accent. Turn it on in Settings → Theme.' }] },
  { v: '0.1.29', date: '2026-12-05', items: [{ icon: '❄️', ru: 'Новогодний снег стал мельче и спокойнее, а на нижней панели лежит сугроб.', en: 'The New Year snow is finer and calmer, and a snowdrift now lies on the bottom bar.' }] },
  { v: '0.1.28', date: '2026-12-04', minor: true },
  { v: '0.1.27', date: '2026-12-04', minor: true },
  {
    v: '0.1.26',
    date: '2026-12-04',
    items: [
      { icon: '🔮', ru: 'Новая сборка сервера «Magic Medium»: Minecraft 1.21.1 на NeoForge, больше сотни модов про магию и приключения. Ставится одной кнопкой в «Нашем модпаке».', en: 'New server modpack “Magic Medium”: Minecraft 1.21.1 on NeoForge with over a hundred magic and adventure mods. Installs with one button in Our Modpack.' },
      { icon: '🌍', ru: 'На сервере новый мир. Старый мир 26.3 сохранён в архиве.', en: 'The server has a fresh world. The old 26.3 world is archived.' }
    ]
  },
  {
    v: '0.1.25',
    date: '2026-12-01',
    items: [
      { icon: '🗑️', ru: 'Любую сборку, кроме нашего модпака, теперь можно удалить в «Версиях».', en: 'Any profile except our modpack can now be deleted in Versions.' },
      { icon: '🌍', ru: 'Лаунчер теперь только на русском и английском.', en: 'The launcher is now available in Russian and English only.' }
    ]
  },
  {
    v: '0.1.24',
    date: '2026-12-01',
    items: [
      { icon: '🧩', ru: 'Каталог Modrinth и CurseForge: моды, ресурспаки, шейдеры, модпаки и датапаки — с поиском, фильтрами и страницей проекта.', en: 'Modrinth and CurseForge catalog: mods, resource packs, shaders, modpacks and datapacks — with search, filters and project pages.' },
      { icon: '📦', ru: 'Менеджер установленного: включить, выключить, удалить и обновить всё одной кнопкой.', en: 'Installed content manager: enable, disable, remove and update everything with one button.' },
      { icon: '🗂️', ru: 'Сборки со своими настройками и временем игры в каждой. Добавлены NeoForge и Quilt.', en: 'Profiles with their own settings and playtime. NeoForge and Quilt are now supported.' }
    ]
  },
  { v: '0.1.23', date: '2026-12-01', minor: true },
  { v: '0.1.22', date: '2026-12-01', minor: true },
  {
    v: '0.1.21',
    date: '2026-12-01',
    items: [{ icon: '🎮', ru: 'Статус в Discord: друзья видят, что вы в Teaming Launcher, а в игре — что вы на сервере Teaming.', en: 'Discord status: friends see you are in Teaming Launcher, and in game — that you are on the Teaming server.' }]
  },
  { v: '0.1.20', date: '2026-11-30', minor: true },
  {
    v: '0.1.19',
    date: '2026-11-30',
    items: [{ icon: '👥', ru: 'Нажмите на число игроков онлайн — откроется список тех, кто сейчас на сервере.', en: 'Click the online player count to see who is on the server right now.' }]
  },
  {
    v: '0.1.18',
    date: '2026-11-30',
    items: [
      { icon: '🧯', ru: 'Если игра вылетела, лаунчер сам находит отчёт и коротко объясняет причину. Отчёт можно открыть или скопировать одной кнопкой — и отправить админу.', en: 'If the game crashes, the launcher finds the crash report and explains the cause in short. Open or copy the report with one button and send it to an admin.' },
      { icon: '🧠', ru: 'Сборке по умолчанию выделяется 6 ГБ памяти на компьютерах с 16 ГБ и больше — меньше вылетов посреди игры.', en: 'The modpack now gets 6 GB of memory by default on computers with 16 GB or more — fewer crashes mid-game.' }
    ]
  },
  { v: '0.1.17', date: '2026-11-29', minor: true },
  {
    v: '0.1.16',
    date: '2026-11-29',
    items: [{ icon: '📰', ru: 'Окно «Что нового»: после обновления видно, что изменилось. Открыть его можно и в настройках.', en: 'A “What’s new” window: after an update you see what changed. You can also open it in Settings.' }]
  },
  {
    v: '0.1.15',
    date: '2026-11-29',
    items: [
      { icon: '🦊', ru: 'Новогодняя сцена на главной: над нижней панелью гуляют звери — кролики, песец, медведица с медвежатами, снежный и железный големы, олени.', en: 'A New Year scene on the home page: animals walk above the bottom panel — rabbits, an arctic fox, a polar bear with cubs, snow and iron golems, reindeer.' },
      { icon: '🛷', ru: 'По небу пролетает Дед Мороз на санях — четыре маршрута, включая мёртвую петлю. А ещё сова на карточке сервера и фейерверки.', en: 'Ded Moroz flies across the sky on his sleigh — four routes, including a loop. Plus an owl on the server card and fireworks.' }
    ]
  },
  {
    v: '0.1.14',
    date: '2026-11-29',
    items: [{ icon: '⚡', ru: 'Лаунчер стал заметно легче: анимации не чаще 60 кадров/с, в игре и в свёрнутом окне — стоят.', en: 'The launcher is much lighter: animations run at up to 60 fps and stop while you play or when the window is minimized.' }]
  },
  {
    v: '0.1.13',
    date: '2026-11-29',
    items: [{ icon: '🌌', ru: 'Северное сияние в новогоднем оформлении.', en: 'Northern lights in the New Year theme.' }]
  },
  { v: '0.1.12', date: '2026-11-29', minor: true },
  {
    v: '0.1.11',
    date: '2026-11-29',
    items: [
      { icon: '🎄', ru: 'Оформления: новогоднее (снег, гирлянда, отсчёт до Нового года), «Чёрное золото» и классическое — Настройки → Оформление.', en: 'Themes: New Year (snow, string lights, New Year countdown), Black gold and Classic — Settings → Theme.' },
      { icon: '🎅', ru: 'Новогодние детали для скина: колпак Деда Мороза, свитер, шарф, варежки, гирлянда и другие.', en: 'New Year skin details: Santa hat, holiday sweater, scarf, mittens, string lights and more.' }
    ]
  },
  {
    v: '0.1.10',
    date: '2026-11-29',
    items: [{ icon: '🧣', ru: 'Плащ виден в игре в полном HD (до 512×256).', en: 'Capes now show in full HD in game (up to 512×256).' }]
  },
  {
    v: '0.1.9',
    date: '2026-11-29',
    items: [
      { icon: '🖌️', ru: 'Редактор скина: кисть в 3D рисует ровно под курсором; новые инструменты — светлее, темнее, шум, кисть 3×3.', en: 'Skin editor: the 3D brush paints exactly under the cursor; new tools — lighter, darker, noise, 3×3 brush.' },
      { icon: '🖼️', ru: 'Плащ можно загрузить из любой картинки — она впишется в лицевую сторону.', en: 'Any picture can be loaded as a cape — it is fitted onto the front.' }
    ]
  },
  {
    v: '0.1.8',
    date: '2026-11-29',
    items: [{ icon: '🔑', ru: 'Вход по паролю временно убран: ник снова привязан к компьютеру, ник вводится слева внизу.', en: 'Password login is temporarily removed: your nickname is bound to this computer again, enter it in the bottom left.' }]
  },
  { v: '0.1.7', date: '2026-11-28', minor: true },
  {
    v: '0.1.6',
    date: '2026-11-28',
    items: [
      { icon: '🌍', ru: 'Языки: English, Türkçe, فارسی, ไทย, Deutsch — Настройки → Язык.', en: 'Languages: English, Türkçe, فارسی, ไทย, Deutsch — Settings → Language.' },
      { icon: '🧍', ru: 'Скин — отдельная вкладка в меню.', en: 'Skin is now a separate tab.' }
    ]
  }
]

/** Сравнение версий «0.1.10» > «0.1.9». */
export function cmpVer(a, b) {
  const pa = String(a || '0').split('.').map(Number)
  const pb = String(b || '0').split('.').map(Number)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0)
    if (d) return d
  }
  return 0
}

/** Записи новее seen и не новее current (самые свежие — первыми). */
export function newSince(seen, current) {
  return WHATS_NEW.filter((e) => cmpVer(e.v, seen) > 0 && cmpVer(e.v, current) <= 0)
}

/** Текст пункта: русский — для русского интерфейса, для всех остальных — английский. */
export const itemText = (it) => (getLang() === 'ru' ? it.ru : it.en) || it.ru
