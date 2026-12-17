import { astToJSX, type MarkdownToJSX, parser, RuleType } from 'markdown-to-jsx/react'
import { readNote } from '../../shared/note'
import type { Note } from '../../shared/types'

const options: MarkdownToJSX.Options = {
  forceBlock: true,
  disableFrontmatter: true,
  disableParsingRawHTML: true,
  overrides: {
    code: ({ children }: React.ComponentProps<'code'>) => <code>{children}</code>,
    img: ({ alt }: { alt?: string }) => <span>{alt}</span>,
    a: ({ href, children }: React.ComponentProps<'a'>) => href && /^https?:\/\//i.test(href)
      ? <a href={href} target="_blank" rel="noopener noreferrer">{children}</a> : <>{children}</>,
  },
}

export function noteText(note: Note) {
  try {
    const { body, author } = readNote(note)
    const prefix = note.content.slice(0, note.content.length - body.length)
    const header = prefix && !prefix.endsWith('\n') ? prefix + '\n' : prefix
    return { body, author, header }
  } catch {
    return { body: note.content, header: '', invalid: true }
  }
}

function plain(nodes: MarkdownToJSX.ASTNode[]): string {
  return nodes.map(node => {
    if ('children' in node && node.children) return plain(node.children)
    if ('items' in node) return node.items.map(plain).join(' ')
    if ('text' in node) return node.text
    if ('alt' in node) return node.alt
    return ' '
  }).join('').replace(/\s+/g, ' ')
}

export function notePreview(note: Note) {
  const { body, invalid } = noteText(note)
  if (invalid) return 'Check note header'
  const first = body.trimStart().split(/\r?\n/, 1)[0].slice(0, 512)
  const text = plain(parser(first, options)).trim()
  return text.length > 96 ? text.slice(0, 95) + '…' : text || 'Note'
}

export function documentView(body: string, label: string) {
  const nodes = parser(body, options)
  const first = nodes[0]
  let title = label
  if (first?.type === RuleType.heading && first.level === 1) {
    const heading = plain(first.children).trim()
    if (heading && (label === 'Note' || heading.toLowerCase() === label.toLowerCase())) {
      title = heading
      nodes.shift()
    }
  }
  return { title, content: <article className="record-text">{astToJSX(nodes, { ...options, wrapper: null })}</article> }
}
