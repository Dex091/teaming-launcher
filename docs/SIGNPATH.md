# Подпись кода через SignPath Foundation — подготовка

Бесплатная подпись установщика для открытых проектов: https://signpath.org/apply
Подавать стоит, когда у проекта появится история и пользователи: SignPath не подписывает программы,
«исходный код которых никто не знает», и решение не обжалуется.

## Чек-лист

- [x] Открытая лицензия OSI — Apache 2.0 (`LICENSE`, `NOTICE`)
- [x] Нет закрытых компонентов в установщике (моды скачиваются отдельно и не входят в него)
- [x] Есть выпущенные версии в том виде, который будем подписывать (NSIS-установщик)
- [x] Политика конфиденциальности — `PRIVACY.md`
- [x] Сборка из исходников на CI — `.github/workflows/build.yml` (GitHub Actions)
- [x] Описание возможностей на странице скачивания — README и страница релиза
- [x] Установщик с удалением (NSIS, «Установка и удаление программ»)
- [ ] **MFA (двухфакторная защита) в GitHub** — включить всем, у кого есть доступ к репозиторию (см. ниже)
- [x] Отключаемая отправка ника на mc-heads.net — Настройки → «Голова скина по нику» (с версии 0.1.5)
- [ ] После одобрения: раздел «Code signing policy» в README (текст ниже) и подключение SignPath к workflow

## Как включить MFA на GitHub

1. github.com → аватар справа вверху → **Settings** → **Password and authentication**.
2. **Enable two-factor authentication**.
3. Выбрать приложение-аутентификатор (Google Authenticator, Microsoft Authenticator, Aegis…), отсканировать QR-код, ввести код.
4. **Обязательно сохранить коды восстановления** (Download recovery codes) — без них при потере телефона в аккаунт не попасть.

После включения `gh` в терминале продолжит работать — повторно входить не нужно.

## Черновик заявки (на английском)

**Project name:** Teaming Launcher
**Repository:** https://github.com/Dex091/teaming-launcher
**License:** Apache-2.0
**Homepage / download page:** https://github.com/Dex091/teaming-launcher/releases/latest

**Description:**
Teaming Launcher is an open-source Minecraft: Java Edition launcher (Electron + React) built for the Teaming
community. It installs vanilla Minecraft, Fabric and Forge from official sources, installs the community
modpack and mods from Modrinth/CurseForge, includes a skin and cape editor, and updates itself from GitHub
Releases. It ships with Teaming Guard, an open-source Fabric mod (in the same repository) that lets the
community server verify that players join through the launcher with the approved modpack.

**What will be signed:** the Windows NSIS installer `Teaming-Launcher-Setup-<version>.exe`
and the `Teaming Launcher.exe` inside it, built by GitHub Actions (`.github/workflows/build.yml`)
from tagged releases.

**Team / roles:**
- Author, reviewer, approver: Dex091 (repository owner)

**Privacy:** no telemetry; see `PRIVACY.md` for every network endpoint and what is sent.

## Текст для README после одобрения (обязательный)

```markdown
## Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).

- Committers and reviewers: [Dex091](https://github.com/Dex091)
- Approvers: [Dex091](https://github.com/Dex091)

Privacy policy: this program will not transfer any information to other networked systems unless
specifically requested by the user or the person installing or operating it — see [PRIVACY.md](PRIVACY.md).
```
