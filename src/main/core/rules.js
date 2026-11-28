import os from 'node:os'

export const OS_NAME = { win32: 'windows', darwin: 'osx', linux: 'linux' }[process.platform] || 'linux'

function cmpVersion(a, b) {
  const pa = String(a).split('.').map(Number)
  const pb = String(b).split('.').map(Number)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0)
    if (d) return d
  }
  return 0
}

function osMatches(rule) {
  if (rule.name && rule.name !== OS_NAME) return false
  if (rule.arch) {
    if (rule.arch === 'x86' && process.arch !== 'ia32') return false
    if (rule.arch === 'arm64' && process.arch !== 'arm64') return false
  }
  if (rule.version) {
    try {
      if (!new RegExp(rule.version).test(os.release())) return false
    } catch {}
  }
  if (rule.versionRange) {
    const rel = os.release()
    if (rule.versionRange.min && cmpVersion(rel, rule.versionRange.min) < 0) return false
    if (rule.versionRange.max && cmpVersion(rel, rule.versionRange.max) >= 0) return false
  }
  return true
}

/** Правила Mojang: последнее совпавшее правило решает allow/disallow. */
export function rulesAllow(rules, features = {}) {
  if (!rules || !rules.length) return true
  let allow = false
  for (const r of rules) {
    let match = true
    if (r.os && !osMatches(r.os)) match = false
    if (r.features) {
      for (const [k, v] of Object.entries(r.features)) if (!!features[k] !== v) match = false
    }
    if (match) allow = r.action === 'allow'
  }
  return allow
}

/** Разворачивает массив аргументов (строки и {rules, value}) в плоский список. */
export function flattenArgs(list, features) {
  const out = []
  for (const a of list || []) {
    if (typeof a === 'string') out.push(a)
    else if (rulesAllow(a.rules, features)) out.push(...[].concat(a.value))
  }
  return out
}
