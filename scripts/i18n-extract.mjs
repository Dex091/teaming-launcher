// Оборачивает русские строки интерфейса в t('…') и собирает все фразы в src/shared/i18n/keys.json.
//   node scripts/i18n-extract.mjs            — только собрать фразы (ничего не меняет)
//   node scripts/i18n-extract.mjs --write    — обернуть строки в t() и добавить импорт
// Ключ перевода — сама русская фраза; {0}, {1}… — подстановки из шаблонных строк.
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { parse } = require('@babel/parser')
const traverse = require('@babel/traverse').default
const MagicString = require('magic-string').default || require('magic-string')

const root = path.resolve(import.meta.dirname, '..')
const WRITE = process.argv.includes('--write')
const CYR = /[А-Яа-яЁё]/
const files = process.argv.slice(2).filter((a) => !a.startsWith('--'))
const keys = new Set()

// вызовы, строки в которых не переводим: логи, консоль, отладка
const SKIP_CALLS = /^(console\.\w+|logLine|onLog|log\.push|LOG\.\w+|lines\.push|emit|js|shot|\w*\.executeJavaScript|fsp\.writeFile|path\.join)$/
// отладочные функции (автотесты, скриншоты) — их строки не переводим
const SKIP_FUNCS = /^(snapshots|testLaunch|perfTest|fadeTest|updateTest)$/
const calleeName = (c) => (c.type === 'Identifier' ? c.name : c.type === 'MemberExpression' ? `${calleeName(c.object)}.${c.property.name || ''}` : '')

for (const rel of files) {
  const file = path.join(root, rel)
  const src = fs.readFileSync(file, 'utf8')
  const ast = parse(src, { sourceType: 'module', plugins: ['jsx'] })
  const ms = new MagicString(src)
  let changed = 0
  const skip = (p) => {
    for (let q = p.parentPath; q; q = q.parentPath) {
      const n = q.node
      if (n.type === 'ImportDeclaration' || n.type === 'ExportAllDeclaration') return true
      if (n.type === 'CallExpression') {
        const name = calleeName(n.callee)
        if (name === 't' || SKIP_CALLS.test(name)) return true
      }
      if (n.type === 'FunctionDeclaration' && n.id && SKIP_FUNCS.test(n.id.name)) return true
      if (n.type === 'TemplateLiteral' && q !== p) return false
    }
    return false
  }
  traverse(ast, {
    StringLiteral(p) {
      const v = p.node.value
      if (!CYR.test(v) || skip(p)) return
      if (p.parent.type === 'ObjectProperty' && p.parent.key === p.node) return
      if (v.startsWith('[TEAMING]')) return
      keys.add(v)
      const code = `t(${JSON.stringify(v)})`
      ms.overwrite(p.node.start, p.node.end, p.parent.type === 'JSXAttribute' ? `{${code}}` : code)
      changed++
    },
    JSXText(p) {
      const raw = p.node.value
      if (!CYR.test(raw)) return
      const text = raw.replace(/\s+/g, ' ').trim()
      const lead = raw.match(/^\s*/)[0]
      const trail = raw.match(/\s*$/)[0]
      keys.add(text)
      // пробелы по краям сохраняем, как их видит JSX
      const keepL = /\n/.test(lead) ? lead : lead ? "{' '}" : ''
      const keepR = /\n/.test(trail) ? trail : trail ? "{' '}" : ''
      ms.overwrite(p.node.start, p.node.end, `${keepL}{t(${JSON.stringify(text)})}${keepR}`)
      changed++
    },
    TemplateLiteral(p) {
      if (!p.node.quasis.some((q) => CYR.test(q.value.cooked)) || skip(p)) return
      if (p.parent.type === 'TaggedTemplateExpression') return
      let key = ''
      const args = []
      p.node.quasis.forEach((q, i) => {
        key += q.value.cooked
        if (i < p.node.expressions.length) {
          key += `{${i}}`
          const e = p.node.expressions[i]
          args.push(src.slice(e.start, e.end))
        }
      })
      if (key.startsWith('[TEAMING]')) return
      keys.add(key)
      ms.overwrite(p.node.start, p.node.end, args.length ? `t(${JSON.stringify(key)}, [${args.join(', ')}])` : `t(${JSON.stringify(key)})`)
      changed++
      p.skip()
    }
  })
  if (changed && WRITE) {
    const importPath = path.relative(path.dirname(file), path.join(root, 'src/shared/i18n/index.js')).split(path.sep).join('/')
    const imp = `import { t } from '${importPath.startsWith('.') ? importPath : './' + importPath}'\n`
    if (!/import \{ t \} from/.test(src)) {
      // после последнего import
      const last = ast.program.body.filter((n) => n.type === 'ImportDeclaration').pop()
      if (last) ms.appendLeft(last.end, '\n' + imp.trimEnd())
      else ms.prepend(imp)
    }
    fs.writeFileSync(file, ms.toString())
  }
  console.log(`${rel}: ${changed}`)
}

const out = path.join(root, 'src/shared/i18n/keys.json')
fs.mkdirSync(path.dirname(out), { recursive: true })
let prev = []
try {
  prev = JSON.parse(fs.readFileSync(out, 'utf8'))
} catch {}
const all = [...new Set([...prev, ...keys])].sort()
fs.writeFileSync(out, JSON.stringify(all, null, 1) + '\n')
console.log('фраз всего:', all.length)
