import { Fragment, type ReactNode } from 'react'
import { parseMarks, type MarkNode } from './marks'

function draw(nodes: MarkNode[]): ReactNode[] {
  return nodes.map((n, i) => {
    if (n.kind === 'text') return <Fragment key={i}>{n.text}</Fragment>
    if (n.kind === 'a') return <a key={i} href={n.href}>{draw(n.children)}</a>
    const Tag = n.kind === 'b' ? 'strong' : n.kind === 'i' ? 'em' : 'u'
    return <Tag key={i}>{draw(n.children)}</Tag>
  })
}

/** Marked text drawn read-only (bold, italic, underline, safe links). */
export function Marked({ text }: { text: string }) {
  return <>{draw(parseMarks(text))}</>
}
