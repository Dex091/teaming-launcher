const CODES = {
  0: '#000000', 1: '#0000AA', 2: '#00AA00', 3: '#00AAAA', 4: '#AA0000', 5: '#AA00AA',
  6: '#FFAA00', 7: '#AAAAAA', 8: '#555555', 9: '#5555FF', a: '#55FF55', b: '#55FFFF',
  c: '#FF5555', d: '#FF55FF', e: '#FFFF55', f: '#FFFFFF'
}
const NAMED = {
  black: '0', dark_blue: '1', dark_green: '2', dark_aqua: '3', dark_red: '4', dark_purple: '5',
  gold: '6', gray: '7', dark_gray: '8', blue: '9', green: 'a', aqua: 'b', red: 'c',
  light_purple: 'd', yellow: 'e', white: 'f'
}

/** Разбирает строку с §-кодами в сегменты. */
function legacy(text, base) {
  const out = []
  let style = { ...base }
  let buf = ''
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '§' && i + 1 < text.length) {
      if (buf) out.push({ text: buf, ...style })
      buf = ''
      const c = text[++i].toLowerCase()
      if (CODES[c]) style = { color: CODES[c] }
      else if (c === 'l') style = { ...style, bold: true }
      else if (c === 'o') style = { ...style, italic: true }
      else if (c === 'n') style = { ...style, underline: true }
      else if (c === 'm') style = { ...style, strike: true }
      else if (c === 'r') style = {}
    } else buf += text[i]
  }
  if (buf) out.push({ text: buf, ...style })
  return out
}

function walk(node, base = {}) {
  if (node == null) return []
  if (typeof node === 'string') return legacy(node, base)
  if (Array.isArray(node)) return node.flatMap((n) => walk(n, base))
  const color = node.color ? (node.color.startsWith('#') ? node.color : CODES[NAMED[node.color]]) : base.color
  const style = {
    color,
    bold: node.bold ?? base.bold,
    italic: node.italic ?? base.italic,
    underline: node.underlined ?? base.underline,
    strike: node.strikethrough ?? base.strike
  }
  return [...legacy(node.text || '', style), ...walk(node.extra || [], style)]
}

export function Motd({ value }) {
  const segs = walk(value)
  return (
    <span className="motd">
      {segs.map((s, i) => (
        <span
          key={i}
          style={{
            color: s.color,
            fontWeight: s.bold ? 700 : undefined,
            fontStyle: s.italic ? 'italic' : undefined,
            textDecoration: [s.underline && 'underline', s.strike && 'line-through'].filter(Boolean).join(' ') || undefined
          }}
        >
          {s.text}
        </span>
      ))}
    </span>
  )
}
