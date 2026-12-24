// npm test — проверки ядра лаунчера без Electron и без интернета (всё на локальном сервере).
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'

const root = path.resolve(import.meta.dirname, '..')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'teaming-test-'))
const sha1 = (b) => crypto.createHash('sha1').update(b).digest('hex')
const listen = (srv) => new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok(srv.address().port)))
let core
let web
let base
const hits = {}

before(async () => {
  const { build } = createRequire(import.meta.url)('esbuild')
  const outfile = path.join(tmp, 'core.mjs')
  await build({
    stdin: {
      contents: ['net', 'json', 'launch', 'loaders', 'serverPing', 'instances', 'mods', 'settings'].map((m) => `export * from './${m}.js'`).join('\n'),
      resolveDir: path.join(root, 'src/main/core')
    },
    bundle: true, platform: 'node', format: 'esm', outfile, logLevel: 'error',
    banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" }
  })
  core = await import(pathToFileURL(outfile))
  web = http.createServer((req, res) => {
    hits[req.url] = (hits[req.url] || 0) + 1
    if (req.url === '/missing') return res.writeHead(404).end()
    if (req.url === '/broken') { res.writeHead(200, { 'content-length': 100 }); res.write('half'); return setTimeout(() => res.destroy(), 30) }
    res.end('data:' + req.url)
  })
  base = `http://127.0.0.1:${await listen(web)}`
})
after(() => {
  web.close()
  fs.rmSync(tmp, { recursive: true, force: true })
})

test('downloadAll: одинаковый путь качается один раз, готовое пропускается', async () => {
  const f = path.join(tmp, 'a/one')
  const task = { url: base + '/one', path: f, sha1: sha1('data:/one'), size: 9 }
  assert.equal(await core.downloadAll([task, { ...task }]), 1)
  assert.equal(hits['/one'], 1)
  assert.equal(await core.downloadAll([task]), 0)
})

test('download: 404 не повторяется, оборванная загрузка не портит счётчик и не оставляет .part', async () => {
  await assert.rejects(core.download(base + '/missing', path.join(tmp, 'm')), /404/)
  assert.equal(hits['/missing'], 1)
  let bytes = 0
  await assert.rejects(core.download(base + '/broken', path.join(tmp, 'b'), { onBytes: (n) => (bytes += n) }, 2))
  assert.equal(hits['/broken'], 2)
  assert.equal(bytes, 0)
  assert.ok(!fs.existsSync(path.join(tmp, 'b.part')))
})

test('нет сети — понятная ошибка с кодом NETWORK', async () => {
  await assert.rejects(core.fetchJson('http://127.0.0.1:1/x', 1), (e) => e.code === 'NETWORK' && /127\.0\.0\.1/.test(e.message))
})

test('writeJson: побеждает последняя запись, временных файлов не остаётся', async () => {
  const f = path.join(tmp, 'j/s.json')
  await Promise.all([1, 2, 3, 4, 5].map((n) => core.writeJson(f, { n })))
  assert.equal(JSON.parse(fs.readFileSync(f, 'utf8')).n, 5)
  assert.deepEqual(fs.readdirSync(path.dirname(f)), ['s.json'])
})

test('installedLoader: находит самый свежий установленный загрузчик', async () => {
  const dirs = { versions: path.join(tmp, 'versions') }
  for (const id of ['fabric-loader-0.9.0-1.21.1', 'fabric-loader-0.16.10-1.21.1', 'fabric-loader-0.17.0-1.21', '1.20.1-forge-47.2.0', 'neoforge-21.1.77', 'neoforge-21.1.268', '1.21.1']) {
    fs.mkdirSync(path.join(dirs.versions, id), { recursive: true })
    fs.writeFileSync(path.join(dirs.versions, id, id + '.json'), '{}')
  }
  const find = (loader, mc) => core.installedLoader(dirs, { loader, mc })
  assert.equal(await find('fabric', '1.21.1'), 'fabric-loader-0.16.10-1.21.1')
  assert.equal(await find('forge', '1.20.1'), '1.20.1-forge-47.2.0')
  assert.equal(await find('neoforge', '1.21.1'), 'neoforge-21.1.268')
  assert.equal(await find('quilt', '1.21.1'), undefined)
})

test('splitArgs: кавычки сохраняют пробелы', () => {
  assert.deepEqual(core.splitArgs('  -Xss2M -Dp="C:\\My Games\\x"  '), ['-Xss2M', '-Dp=C:\\My Games\\x'])
  assert.deepEqual(core.splitArgs(''), [])
})

test('pingServer: без players не падает; мусор и молчаливый разрыв — ошибка, а не вечное ожидание', async () => {
  const reply = (json) => {
    const s = Buffer.from(json)
    const body = Buffer.concat([Buffer.from([0, s.length]), s])
    return Buffer.concat([Buffer.from([body.length]), body])
  }
  const run = async (onData) => {
    const srv = net.createServer((c) => (c.on('error', () => {}), c.once('data', () => onData(c))))
    const port = await listen(srv)
    try {
      return await core.pingServer('127.0.0.1', port, 2000)
    } finally {
      srv.close()
    }
  }
  assert.deepEqual((await run((c) => c.write(reply('{"version":{"name":"x"}}')))).players, { online: 0, max: 0 })
  await assert.rejects(run((c) => c.write(reply('not json'))))
  await assert.rejects(run((c) => c.end()))
})

test('сборки: прежний модпак не висит отдельной карточкой, наш модпак не удалить без сети', async () => {
  const dirs = { root: path.join(tmp, 'root'), versions: path.join(tmp, 'root/versions'), game: path.join(tmp, 'root') }
  fs.mkdirSync(path.join(dirs.root, 'instances/magic-medium/saves/w'), { recursive: true })
  fs.writeFileSync(path.join(dirs.root, 'instances.json'), JSON.stringify({
    'teaming-pack': { mc: '26.3', loader: 'fabric', playtime: 1000 },
    'magic-medium': { mc: '1.21.1', loader: 'neoforge', playtime: 500 },
    '1.20.1-fabric': { mc: '1.20.1', loader: 'fabric', playtime: 7 }
  }))
  const list = await core.listInstances(dirs, { id: 'magic-medium', name: 'MM', minecraft: '1.21.1', loader: 'neoforge' })
  assert.deepEqual(list.map((i) => [i.key, i.playtime]).sort(), [['1.20.1-fabric', 7], ['magic-medium', 1500]])
  await assert.rejects(core.deleteInstance(dirs, 'magic-medium', null))
  assert.ok(fs.existsSync(path.join(dirs.root, 'instances/magic-medium/saves/w')))
  await core.deleteInstance(dirs, '1.20.1-fabric', null)
})
