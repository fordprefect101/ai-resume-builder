/**
 * Formatting marks, the same rules as api/formatting.py:
 * **bold**, *italic*, ++underline++, [label](https://link), and a backslash before
 * a literal \ * + [ ]. Only http(s) and mailto links are kept.
 */

export type MarkNode =
  | { kind: 'text'; text: string }
  | { kind: 'b' | 'i' | 'u'; children: MarkNode[] }
  | { kind: 'a'; href: string; children: MarkNode[] }

const SAFE_URL = /^(https?:\/\/|mailto:)[^\s<>"']+$/i

export function safeUrl(url: string): boolean {
  return SAFE_URL.test(url)
}

/** Plain text as marked text that shows exactly the same characters. */
export function escapePlain(text: string): string {
  return text.replace(/([\\*+[\]])/g, '\\$1')
}

/** Marked text without its marks (for counting, matching, labels). */
export function plainText(marked: string): string {
  return flatten(parseMarks(marked))
}

function flatten(nodes: MarkNode[]): string {
  return nodes.map((n) => (n.kind === 'text' ? n.text : flatten(n.children))).join('')
}

const DELIMS: Array<{ token: string; kind: 'b' | 'i' | 'u' }> = [
  { token: '**', kind: 'b' },
  { token: '++', kind: 'u' },
  { token: '*', kind: 'i' },
]

/** Find the end of a link "[label](url)" starting at `start` ("["), or -1. */
function linkAt(src: string, start: number): { label: string; url: string; end: number } | null {
  let i = start + 1
  let label = ''
  while (i < src.length && src[i] !== ']') {
    if (src[i] === '\\' && i + 1 < src.length) {
      label += src.slice(i, i + 2)
      i += 2
      continue
    }
    if (src[i] === '[') return null
    label += src[i]
    i += 1
  }
  if (src[i] !== ']' || src[i + 1] !== '(') return null
  i += 2
  let url = ''
  let depth = 0
  while (i < src.length) {
    const c = src[i]
    if (/\s/.test(c)) return null
    if (c === '(') depth += 1
    if (c === ')') {
      if (depth === 0) break
      depth -= 1
    }
    url += c
    i += 1
  }
  if (src[i] !== ')') return null
  return { label, url, end: i + 1 }
}

export function parseMarks(src: string): MarkNode[] {
  const out: MarkNode[] = []
  let buf = ''
  const push = () => {
    if (buf) out.push({ kind: 'text', text: buf })
    buf = ''
  }
  let i = 0
  while (i < src.length) {
    const c = src[i]
    if (c === '\\' && i + 1 < src.length && '\\*+[]'.includes(src[i + 1])) {
      buf += src[i + 1]
      i += 2
      continue
    }
    if (c === '[') {
      const link = linkAt(src, i)
      if (link) {
        push()
        const children = parseMarks(link.label)
        if (safeUrl(link.url)) out.push({ kind: 'a', href: link.url, children })
        else out.push(...children)
        i = link.end
        continue
      }
    }
    const delim = DELIMS.find((d) => src.startsWith(d.token, i))
    if (delim) {
      const close = findClose(src, i + delim.token.length, delim.token)
      if (close > i + delim.token.length) {
        push()
        out.push({ kind: delim.kind, children: parseMarks(src.slice(i + delim.token.length, close)) })
        i = close + delim.token.length
        continue
      }
      // An unmatched mark is shown as written.
      buf += delim.token
      i += delim.token.length
      continue
    }
    buf += c
    i += 1
  }
  push()
  return out
}

function findClose(src: string, from: number, token: string): number {
  let i = from
  while (i < src.length) {
    if (src[i] === '\\') {
      i += 2
      continue
    }
    if (token === '*' && src.startsWith('**', i)) {
      // Skip a bold run inside italics.
      const inner = findClose(src, i + 2, '**')
      if (inner === -1) return -1
      i = inner + 2
      continue
    }
    // "***" closing bold+italic: the italic star belongs inside the bold.
    if (token === '**' && src.startsWith('***', i)) return i + 1
    if (src.startsWith(token, i)) return i
    i += 1
  }
  return -1
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** HTML for a contenteditable element. Only b, i, u and safe links are produced. */
export function marksToHtml(src: string): string {
  const render = (nodes: MarkNode[]): string =>
    nodes
      .map((n) => {
        if (n.kind === 'text') return escapeHtml(n.text)
        if (n.kind === 'a') return `<a href="${escapeHtml(n.href)}">${render(n.children)}</a>`
        return `<${n.kind}>${render(n.children)}</${n.kind}>`
      })
      .join('')
  return render(parseMarks(src))
}

type Style = { b: boolean; i: boolean; u: boolean; href: string | null }

/**
 * Marked text from what the person typed in a contenteditable element.
 * Anything not bold, italic, underline or a link (pasted colours, fonts, headings)
 * is dropped; line breaks become spaces.
 */
export function htmlToMarks(root: Node): string {
  const runs: Array<{ text: string; style: Style }> = []
  const walk = (node: Node, style: Style) => {
    if (node.nodeType === Node.TEXT_NODE) {
      runs.push({ text: (node.textContent ?? '').replace(/\s+/g, ' '), style })
      return
    }
    if (!(node instanceof HTMLElement)) return
    if (node.tagName === 'BR') {
      runs.push({ text: ' ', style })
      return
    }
    const tag = node.tagName
    const css = node.style
    const next: Style = {
      b: style.b || tag === 'B' || tag === 'STRONG' || Number(css.fontWeight) >= 600 || css.fontWeight === 'bold',
      i: style.i || tag === 'I' || tag === 'EM' || css.fontStyle === 'italic',
      u: style.u || tag === 'U' || css.textDecorationLine.includes('underline') || css.textDecoration.includes('underline'),
      href:
        tag === 'A' && safeUrl(node.getAttribute('href') ?? '')
          ? node.getAttribute('href')
          : style.href,
    }
    node.childNodes.forEach((child) => walk(child, next))
  }
  root.childNodes.forEach((child) => walk(child, { b: false, i: false, u: false, href: null }))

  // Merge neighbouring runs with the same look, then write marks around each run.
  const merged: typeof runs = []
  for (const run of runs) {
    const last = merged[merged.length - 1]
    if (last && sameStyle(last.style, run.style)) last.text += run.text
    else if (run.text) merged.push({ ...run })
  }
  let out = ''
  let i = 0
  while (i < merged.length) {
    const href = merged[i].style.href
    if (href) {
      let label = ''
      while (i < merged.length && merged[i].style.href === href) {
        label += styled(merged[i].text, merged[i].style)
        i += 1
      }
      out += `[${label}](${href})`
      continue
    }
    out += styled(merged[i].text, merged[i].style)
    i += 1
  }
  return out.replace(/\s+/g, ' ').trim()
}

function sameStyle(a: Style, b: Style) {
  return a.b === b.b && a.i === b.i && a.u === b.u && a.href === b.href
}

function styled(text: string, style: Style): string {
  // Marks hug the words: spaces stay outside, so "** word**" never happens.
  const lead = text.match(/^\s*/)?.[0] ?? ''
  const trail = text.slice(lead.length).match(/\s*$/)?.[0] ?? ''
  const core = text.slice(lead.length, text.length - trail.length)
  if (!core) return text
  let body = escapePlain(core)
  if (style.u) body = `++${body}++`
  if (style.i) body = `*${body}*`
  if (style.b) body = `**${body}**`
  return lead + body + trail
}
