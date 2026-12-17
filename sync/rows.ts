import { createIdFromString, WebSocketUrl } from '@evolu/common'
import { emptyRecord, type Connection, type FitnessRecord } from '../shared/types.ts'

export const relays = ['wss://evolu.linky.fit/', 'wss://evolu.eu.freedomrelay.dev/'].map(url => ({
  type: 'WebSocket' as const,
  url: WebSocketUrl.orThrow(url),
}))

const collections = ['plans', 'sessions', 'measurements', 'notes'] as const
const documents = ['profile', 'goals'] as const
const key = (kind: string, id = '') => createIdFromString<'NitkaRow'>(kind + '/' + id)
type Key = ReturnType<typeof key>
type Rows = Map<Key, string>
export type Row = { id: Key, payload: string }

export function recordRows(record: FitnessRecord) {
  const rows: Rows = new Map()
  for (const kind of documents) {
    if (record[kind]) rows.set(key(kind), JSON.stringify({ kind, value: record[kind] }))
  }
  for (const kind of collections) {
    for (const value of record[kind]) {
      const id = key(kind, value.id)
      if (rows.has(id)) throw new Error('Duplicate record ID')
      rows.set(id, JSON.stringify({ kind, value }))
    }
  }
  return rows
}

export function connectionRows(list: Connection[]): Rows {
  return new Map(list.map(item => [key('connections', item.id), JSON.stringify(item)]))
}

export function readRecord(rows: Iterable<{ id: Key, payload: string | null }>): FitnessRecord {
  const record = emptyRecord()
  for (const {id, payload} of rows) {
    if (!payload) continue
    const { kind, value }: { kind: string, value: unknown } = JSON.parse(payload)
    if (kind === 'goals' || kind === 'profile') {
      if (typeof value !== 'string' || id !== key(kind)) throw new Error('Invalid document')
      record[kind] = value
    } else {
      const collection = collections.find(name => name === kind)
      if (!collection || !value || typeof value !== 'object' || !('id' in value) || typeof value.id !== 'string' || id !== key(kind, value.id)) {
        throw new Error('Unrecognized record')
      }
      if (collection !== 'notes' && (!('version' in value) || value.version !== 1)) throw new Error('Unsupported record version')
      const list: unknown[] = record[collection]
      list.push(value)
    }
  }
  return record
}

export function changes(previous: Rows, next: Rows): Row[] {
  const changed: Row[] = []
  for (const [id, payload] of next) {
    if (previous.get(id) !== payload) changed.push({ id, payload })
  }
  // An empty payload is a tombstone in the same LWW column as the value.
  for (const id of previous.keys()) if (!next.has(id)) changed.push({ id, payload: '' })
  return changed
}
