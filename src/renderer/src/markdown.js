// Описания проектов с Modrinth (markdown вперемешку с HTML) и CurseForge (HTML).
// shortcut: простой markdown без таблиц и вложенных списков — хватает для описаний модов; нужно больше — взять marked.
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const inline = (s) =>
  s
    .replace(/`([^`]+)`/g, (_m, c) => `<code>${esc(c)}</code>`)
    .replace(/!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g, '<img alt="$1" src="$2">')
    .replace(/\[([^\]]+)\]\(([^)\s]+)[^)]*\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, (_m, a, b) => `<b>${a || b}</b>`)
    .replace(/(^|[^*\w])\*([^*\n]+)\*/g, '$1<i>$2</i>')
    .replace(/~~([^~]+)~~/g, '<s>$1</s>')

export function mdToHtml(md) {
  const out = []
  let para = []
  let list = null
  let code = null
  const endPara = () => {
    if (para.length) out.push(`<p>${inline(para.join(' '))}</p>`)
    para = []
  }
  const flush = () => {
    endPara()
    if (list) out.push(`</${list}>`)
    list = null
  }
  for (const l of String(md || '').replace(/\r/g, '').split('\n')) {
    if (code) {
      if (/^\s*```/.test(l)) {
        out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`)
        code = null
      } else code.push(l)
      continue
    }
    let m
    if (/^\s*```/.test(l)) {
      flush()
      code = []
    } else if (!l.trim()) flush()
    else if ((m = /^(#{1,6})\s+(.*)/.exec(l))) {
      flush()
      out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`)
    } else if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(l)) {
      flush()
      out.push('<hr>')
    } else if ((m = /^\s*([-*+]|\d+\.)\s+(.*)/.exec(l))) {
      endPara()
      const tag = /\d/.test(m[1]) ? 'ol' : 'ul'
      if (list !== tag) {
        if (list) out.push(`</${list}>`)
        out.push(`<${tag}>`)
        list = tag
      }
      out.push(`<li>${inline(m[2])}</li>`)
    } else if ((m = /^\s*>\s?(.*)/.exec(l))) {
      flush()
      out.push(`<blockquote>${inline(m[1])}</blockquote>`)
    } else if (/^\s*</.test(l)) {
      flush()
      out.push(inline(l))
    } else {
      if (list) flush()
      para.push(l.trim())
    }
  }
  if (code) out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`)
  flush()
  return out.join('\n')
}

const KEEP = new Set(
  'P BR HR H1 H2 H3 H4 H5 H6 B STRONG I EM S DEL U CODE PRE BLOCKQUOTE UL OL LI A IMG TABLE THEAD TBODY TR TD TH DETAILS SUMMARY SPAN DIV CENTER SMALL SUP SUB FIGURE FIGCAPTION'.split(' ')
)
const DROP = new Set('SCRIPT STYLE IFRAME OBJECT EMBED FORM INPUT BUTTON TEXTAREA SELECT LINK META SVG MATH NOSCRIPT TEMPLATE VIDEO AUDIO'.split(' '))
const ATTRS = new Set(['alt', 'title', 'width', 'height', 'colspan', 'rowspan', 'open'])

/** Чужой HTML → только безопасные теги и атрибуты: без скриптов, обработчиков и javascript:-ссылок. */
export function safeHtml(html) {
  const root = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html').body.firstChild
  const walk = (el) => {
    for (const c of [...el.children]) {
      if (DROP.has(c.tagName)) {
        c.remove()
        continue
      }
      walk(c)
      if (!KEEP.has(c.tagName)) {
        c.replaceWith(...c.childNodes)
        continue
      }
      for (const { name, value } of [...c.attributes]) {
        const ok =
          ATTRS.has(name) || (name === 'href' && c.tagName === 'A' && /^https?:\/\//i.test(value)) || (name === 'src' && c.tagName === 'IMG' && /^https:\/\//i.test(value))
        if (!ok) c.removeAttribute(name)
      }
    }
  }
  walk(root)
  return root.innerHTML
}

// самопроверка в dev: ни обработчиков, ни javascript:-ссылок после очистки
if (import.meta.env?.DEV) {
  const out = safeHtml(mdToHtml('# T\n[x](javascript:alert(1)) <img src=x onerror=alert(1)><script>alert(1)</script> **b**'))
  console.assert(!/onerror|javascript:|<script/i.test(out) && out.includes('<b>b</b>'), 'safeHtml', out)
}
