import { expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { documentView, notePreview, noteText } from './markdown'

const note = { id: 'n1', date: '2026-12-17', content: '---\r\nid: n1\r\nauthor: athlete\r\n---\r\n\r\n# **Long** [run](https://nitka.fit)\n\nEasy pace.' }

test('notes hide and preserve front matter and use a plain title only once', () => {
  const { header, body, author } = noteText(note)
  expect(header + body).toBe(note.content)
  expect(author).toBe('athlete')
  expect(notePreview(note)).toBe('Long run')
  const view = documentView(body, 'Note')
  expect(view.title).toBe('Long run')
  expect(renderToStaticMarkup(view.content)).toBe('<article class="record-text"><p>Easy pace.</p></article>')
  expect(noteText({ ...note, content: '---\nid: n1\n---' }).header).toBe('---\nid: n1\n---\n')
  const broken = { ...note, id: 'n2' }
  expect(noteText(broken)).toMatchObject({ invalid: true, header: '', body: note.content })
})

test('Markdown renders headings, lists, quotes and tables while keeping user HTML and images inert', () => {
  const { content } = documentView([
    '# Goals', '## Running', '- **Easy** miles\n- Rest', '> Steady', '|Day|Km|\n|---|---|\n|Mon|5|',
    '```js style="color:red"\nexample\n```',
    '[site](https://nitka.fit)', '[unsafe](javascript:alert(1))', '<script>alert(1)</script>', '![map](https://example.com/image)',
  ].join('\n\n'), 'Goals')
  const html = renderToStaticMarkup(content)
  expect(html).not.toContain('Goals')
  for (const tag of ['h2', 'ul', 'strong', 'blockquote', 'table']) expect(html).toContain('<' + tag)
  expect(html).toContain('href="https://nitka.fit"')
  expect(html).not.toMatch(/style=|<script|javascript:|<img|example.com/)
})

test('footnotes preserve the same raw HTML restrictions as the document', () => {
  const { content } = documentView('See note[^1].\n\n[^1]: <div style="position:fixed">plain text</div>', 'Note')
  const html = renderToStaticMarkup(content)
  expect(html).toContain('plain text')
  expect(html).not.toContain('<div style=')
})
