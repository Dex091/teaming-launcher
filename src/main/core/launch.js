import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import path from 'node:path'
import fsp from 'node:fs/promises'
import { installVersion } from './install.js'
import { ensureJava } from './java.js'
import { flattenArgs } from './rules.js'
import { version } from '../../../package.json'
import { t } from '../../shared/i18n/index.js'

export function offlineUUID(name) {
  const h = crypto.createHash('md5').update('OfflinePlayer:' + name).digest()
  h[6] = (h[6] & 0x0f) | 0x30
  h[8] = (h[8] & 0x3f) | 0x80
  return h.toString('hex')
}

/** Строка аргументов → список; путь с пробелами можно взять в кавычки. */
export const splitArgs = (s) => (String(s || '').match(/(?:[^\s"]+|"[^"]*")+/g) || []).map((a) => a.replace(/"/g, ''))

const fill = (s, vars) => s.replace(/\$\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m))

/**
 * Готовит и запускает игру. Возвращает ChildProcess.
 * opts: { dirs, settings, versionId, gameDir?, server?: {address, port}, onProgress, onLog }
 */
export async function launchGame({ dirs, settings, versionId, gameDir: gd, server, onProgress, onLog, extraJvm = [] }) {
  const gameDir = gd || dirs.game
  const inst = await installVersion(dirs, versionId, onProgress)
  const { v } = inst

  const component = v.javaVersion?.component || 'jre-legacy'
  const java = settings.javaPath?.trim() || (await ensureJava(dirs, component, onProgress))

  onProgress({ stage: 'launch', text: t("Запускаю Minecraft") })
  await fsp.mkdir(gameDir, { recursive: true })

  const username = (settings.username || '').trim()
  if (!/^[A-Za-z0-9_]{3,16}$/.test(username)) throw new Error(t("Введи ник: 3–16 символов, латиница, цифры и _"))
  const vars = {
    auth_player_name: username,
    version_name: v.id,
    game_directory: gameDir,
    assets_root: dirs.assets,
    game_assets: inst.gameAssets,
    assets_index_name: inst.assetIndex,
    auth_uuid: offlineUUID(username),
    auth_access_token: '0',
    auth_session: '0',
    clientid: '0',
    auth_xuid: '0',
    user_type: 'legacy',
    user_properties: '{}',
    version_type: 'Teaming',
    natives_directory: inst.nativesDir,
    launcher_name: 'teaming-launcher',
    launcher_version: version,
    classpath: inst.classpath.join(path.delimiter),
    classpath_separator: path.delimiter,
    library_directory: dirs.libraries,
    resolution_width: String(settings.width || 1280),
    resolution_height: String(settings.height || 720),
    quickPlayMultiplayer: server ? `${server.address}:${server.port || 25565}` : ''
  }

  const modern = !!v.arguments
  const quickPlay = modern && JSON.stringify(v.arguments.game || []).includes('quickPlayMultiplayer')
  const features = {
    has_custom_resolution: !settings.fullscreen,
    is_quick_play_multiplayer: !!server && quickPlay
  }

  // JVM
  const ram = settings.ramMax || 4096
  const jvm = [`-Xmx${ram}M`, `-Xms${Math.min(settings.ramMin || 1024, ram)}M`]
  const userDefaults = flattenArgs(v.arguments?.['default-user-jvm'], features).filter(
    (a) => !/^-Xm[sx]/.test(a)
  )
  jvm.push(...userDefaults)
  if (modern) jvm.push(...flattenArgs(v.arguments.jvm, features))
  else jvm.push('-Djava.library.path=${natives_directory}', '-cp', '${classpath}')
  // Конфиг логов Mojang выводит XML для их лаунчера — нам нужен читаемый текст,
  // поэтому оставляем встроенный в игру log4j-конфиг и форсим UTF-8 в консоли.
  jvm.push('-Dstdout.encoding=UTF-8', '-Dstderr.encoding=UTF-8')
  jvm.push(...splitArgs(settings.jvmArgs))
  jvm.push(...extraJvm)

  // Игра
  const game = modern ? flattenArgs(v.arguments.game, features) : v.minecraftArguments.split(' ')
  if (!modern && !settings.fullscreen) game.push('--width', '${resolution_width}', '--height', '${resolution_height}')
  if (settings.fullscreen) game.push('--fullscreen')
  if (server && !quickPlay) game.push('--server', server.address, '--port', String(server.port || 25565))

  const args = [...jvm.map((a) => fill(a, vars)), v.mainClass, ...game.map((a) => fill(a, vars))]
  onLog(`[TEAMING] Java: ${java}\n[TEAMING] Версия: ${v.id} · ${v.mainClass} · RAM ${ram} MB\n`)

  const child = spawn(java, args, { cwd: gameDir, windowsHide: true })
  child.stdout.setEncoding('utf8')
  child.stderr.setEncoding('utf8')
  child.stdout.on('data', onLog)
  child.stderr.on('data', onLog)
  return child
}
