import { isMap, parseDocument } from 'yaml'
import type { Note } from './types'

export function noteParts(content: string) {
  const opening = /^\uFEFF?---[ \t]*\r?\n/.exec(content)
  if (!opening) return { body: content }

  const rest = content.slice(opening[0].length)
  const closing = /^---[ \t]*\r?$/m.exec(rest)
  if (!closing) throw new Error('Unclosed note front matter')

  const doc = parseDocument(rest.slice(0, closing.index), { schema: 'failsafe', prettyErrors: false })
  if (doc.errors.length || doc.warnings.length || !isMap(doc.contents)) {
    throw new Error('Invalid note front matter')
  }
  return { body: rest.slice(closing.index + closing[0].length).trimStart(), doc }
}

export function readNote({ content, id, date }: Note): { body: string; author?: string } {
  const { doc, body } = noteParts(content)
  if (!doc) return { body }
  if (doc.has('id') && doc.get('id') !== id) throw new Error('Note ID mismatch')
  if (doc.has('date') && doc.get('date') !== date) throw new Error('Note date mismatch')
  const author = doc.get('author')
  if (author !== undefined && typeof author !== 'string') throw new Error('Invalid note author')
  return { body, author }
}
