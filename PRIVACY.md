# Политика конфиденциальности Teaming Launcher

*English summary below.*

Teaming Launcher **не собирает статистику, не ставит трекеры и не отправляет данные разработчикам**. У нас нет своего сервера, куда лаунчер что-то пересылал бы. Ниже — полный список того, куда лаунчер обращается по сети и что при этом передаётся.

## Куда обращается лаунчер

| Куда | Зачем | Что передаётся |
|---|---|---|
| **GitHub** (`api.github.com`, `github.com`, `raw.githubusercontent.com`, `objects.githubusercontent.com`) | Проверка и загрузка обновлений лаунчера, загрузка модпака сообщества | Обычный запрос на скачивание файла (IP-адрес, версия лаунчера в User-Agent) |
| **Mojang** (`piston-meta.mojang.com`, `launchermeta.mojang.com`, `piston-data.mojang.com`, `libraries.minecraft.net`, `resources.download.minecraft.net`) | Список версий Minecraft, файлы игры, библиотеки, звуки и текстуры, официальная Java | Запрос на скачивание файла |
| **Fabric** (`meta.fabricmc.net`, `maven.fabricmc.net`) | Установка Fabric — только если ты выбрал Fabric или модпак | Запрос на скачивание файла |
| **Forge** (`files.minecraftforge.net`, `maven.minecraftforge.net`) | Установка Forge — только если ты выбрал Forge | Запрос на скачивание файла |
| **Modrinth** (`api.modrinth.com`, `cdn.modrinth.com`) | Поиск и установка модов — только когда ты сам открываешь вкладку Modrinth | Текст поиска, версия игры и загрузчик |
| **CurseForge** (`api.curseforge.com`, `edge.forgecdn.net`) | Поиск и установка модов — только когда ты сам открываешь вкладку CurseForge | Текст поиска, версия игры и загрузчик |
| **mc-heads.net** | Картинка головы скина в лаунчере, если ты не сделал свой скин в редакторе. Отключается: Настройки → «Голова скина по нику» | **Твой ник** |
| **Сервер Minecraft из карточки** (сейчас — сервер Teaming) | Показ онлайна и пинга на главной | Стандартный запрос статуса сервера Minecraft |

## Что получает сервер Teaming, когда ты на него заходишь

Только если ты сам нажал «Играть» или «Подключиться». Мод Teaming Guard передаёт серверу:

- **ник** и **подпись входа** — открытую часть твоего ключа и подпись одноразового числа (секретная часть ключа никогда не покидает компьютер);
- **имена и SHA1-отпечатки загруженных модов** — только имена файлов, без путей на диске;
- **скин и плащ**, если ты сохранил их в редакторе (сервер показывает их другим игрокам);
- **версию лаунчера**.

Сервер хранит привязку «ник → открытый ключ» и последний полученный список модов. Пароли (если включён вход по паролю) **никуда не отправляются и нигде не хранятся** — ни на сервере, ни на диске: на компьютере лежит только вычисленный из пароля ключ.

## Что хранится у тебя на компьютере

Всё в папке `%APPDATA%\.teaming`: настройки лаунчера, игра и моды, ключ входа (`identity`), скин и плащ (`skins`). Удаление этой папки удаляет всё. Лаунчер удаляется через «Установка и удаление программ» Windows; папка с игрой при этом остаётся, её можно удалить вручную.

## Изменения

Политика меняется вместе с кодом лаунчера: история изменений этого файла — в репозитории https://github.com/Dex091/teaming-launcher.

---

## English summary

Teaming Launcher has **no telemetry, analytics or tracking** and does not send any data to its developers. This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it. It only contacts:

- **GitHub** — launcher updates and the community modpack;
- **Mojang, Fabric, Forge** — game files, libraries, Java runtime and mod loaders the user chose;
- **Modrinth / CurseForge** — only when the user searches for or installs mods (search text, game version, loader);
- **mc-heads.net** — the user's nickname, to show the skin head when no custom skin is set (can be turned off in Settings);
- **the Minecraft server shown on the home page** — a standard server status ping;
- **the Teaming server, when the user joins it** — nickname, a login signature (public key only), names and SHA1 hashes of loaded mod files, the user's skin and cape, and the launcher version.

Passwords (password login) are never transmitted or stored; only a key derived from them is kept locally. All local data lives in `%APPDATA%\.teaming`.
