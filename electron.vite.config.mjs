import fs from 'node:fs'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

// Секреты (ключ CurseForge) лежат в secrets.json — он в .gitignore и в GitHub не попадает,
// а при сборке вшивается в лаунчер. Можно и через переменную окружения CURSEFORGE_API_KEY.
let secrets = {}
try {
  secrets = JSON.parse(fs.readFileSync(new URL('./secrets.json', import.meta.url), 'utf8'))
} catch {}
const cfKey = process.env.CURSEFORGE_API_KEY || secrets.curseforgeApiKey || ''

// Описания модов приходят с чужих сайтов и чистятся в markdown.js; CSP — второй рубеж: чужой скрипт не запустится.
// Только в сборке: dev-сервер Vite вставляет в страницу свои скрипты.
const csp = {
  name: 'csp',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      injectTo: 'head-prepend',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content:
          "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data: blob:; font-src 'self' data:; connect-src 'self' data: blob:; base-uri 'none'; form-action 'none'"
      }
    }
  ]
}

export default defineConfig({
  main: { plugins: [externalizeDepsPlugin()], define: { __CF_KEY__: JSON.stringify(cfKey) } },
  preload: { plugins: [externalizeDepsPlugin()] },
  renderer: { plugins: [react(), csp] }
})
