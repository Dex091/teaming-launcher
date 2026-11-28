// Настройки сборки установщика. Обновления — GitHub Releases репозитория из brand.config.json → "github".
const brand = require('./brand.config.json')

function publish() {
  const g = brand.github || {}
  const u = brand.updates?.provider ? brand.updates : { provider: 'github', owner: g.owner, repo: g.repo }
  if (u.provider === 'github' && u.owner && u.repo) return [{ provider: 'github', owner: u.owner, repo: u.repo, releaseType: 'release' }]
  if (u.provider === 'generic' && u.url) return [{ provider: 'generic', url: u.url }]
  // адрес ещё не выбран: всё равно генерируем latest.yml, чтобы файлы были готовы к выкладке
  return [{ provider: 'generic', url: 'https://updates.invalid/teaming-launcher' }]
}

module.exports = {
  appId: 'dev.teaming.launcher',
  productName: 'Teaming Launcher',
  copyright: 'Teaming',
  directories: { output: 'dist', buildResources: 'build' },
  files: ['out/**/*'],
  publish: publish(),
  win: {
    target: [{ target: 'nsis', arch: ['x64'] }],
    icon: 'build/icon.ico',
    artifactName: 'Teaming-Launcher-Setup-${version}.${ext}'
  },
  nsis: {
    oneClick: false,
    allowToChangeInstallationDirectory: true,
    installerIcon: 'build/icon.ico',
    uninstallerIcon: 'build/icon.ico',
    installerHeaderIcon: 'build/icon.ico',
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: 'Teaming Launcher',
    uninstallDisplayName: 'Teaming Launcher',
    differentialPackage: true
  }
}
