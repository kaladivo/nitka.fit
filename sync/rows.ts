import { createIdFromString, maxMutationSize, WebSocketUrl } from '@evolu/common'
import { emptyRecord, type Connection, type FitnessRecord } from '../shared/types.ts'
import { activities, isPlanEdit, reviewWindow, summarize, type PlanEdit } from '../shared/planChanges.ts'
import { monday } from '../shared/dates.ts'

export const relays = ['wss://evolu.linky.fit/', 'wss://evolu.eu.freedomrelay.dev/'].map(url => ({
  type: 'WebSocket' as const,
  url: WebSocketUrl.orThrow(url),
}))

const collections = ['plans', 'sessions', 'measurements', 'notes'] as const
const nutritionCollections = ['recipes', 'meals', 'food', 'shopping'] as const
const documents = ['profile', 'goals'] as const
type Collection = typeof collections[number] | typeof nutritionCollections[number]
const key = (kind: string, id = '') => createIdFromString<'NitkaRow'>(kind + '/' + id)
type Key = ReturnType<typeof key>
type Rows = Map<Key, string>
export type Row = { id: Key, payload: string }
type StoredRow = { id: Key, payload: string | null }

function addRows(rows: Rows, record: FitnessRecord, kinds: readonly Collection[]) {
  for (const kind of kinds) {
    for (const value of record[kind]) {
      const id = key(kind, value.id)
      if (rows.has(id)) throw new Error('Duplicate record ID')
      rows.set(id, JSON.stringify({ kind, value }))
    }
  }
  return rows
}

/** Rows for the 'fitness' table. Installed apps throw on any other kind there. */
export function recordRows(record: FitnessRecord) {
  const rows: Rows = new Map()
  for (const kind of documents) {
    if (record[kind]) rows.set(key(kind), JSON.stringify({ kind, value: record[kind] }))
  }
  return addRows(rows, record, collections)
}

/** Rows for the 'nutrition' table. */
export function nutritionRows(record: FitnessRecord) {
  return addRows(new Map(), record, nutritionCollections)
}

export function connectionRows(list: Connection[]): Rows {
  return new Map(list.map(item => [key('connections', item.id), JSON.stringify(item)]))
}

function checkedCollection<T extends Collection>(kinds: readonly T[], id: Key, kind: string, value: unknown): T {
  const collection = kinds.find(name => name === kind)
  if (!collection || !value || typeof value !== 'object' || !('id' in value) || typeof value.id !== 'string' || id !== key(kind, value.id)) {
    throw new Error('Unrecognized record')
  }
  if (collection !== 'notes' && (!('version' in value) || value.version !== 1)) throw new Error('Unsupported record version')
  return collection
}

export function readRecord(rows: Iterable<StoredRow>, history?: PlanEdit[]): FitnessRecord {
  const record = emptyRecord()
  for (const {id, payload} of rows) {
    if (!payload) continue
    const { kind, value, edits }: { kind: string, value: unknown, edits?: unknown } = JSON.parse(payload)
    if (kind === 'goals' || kind === 'profile') {
      if (typeof value !== 'string' || id !== key(kind)) throw new Error('Invalid document')
      record[kind] = value
    } else {
      const list: unknown[] = record[checkedCollection(collections, id, kind, value)]
      list.push(value)
      if (history && kind === 'plans' && Array.isArray(edits)) history.push(...edits.filter(isPlanEdit))
    }
  }
  return record
}

export function readNutrition(rows: Iterable<StoredRow>): Pick<FitnessRecord, typeof nutritionCollections[number]> {
  const { recipes, meals, food, shopping } = emptyRecord()
  const record = { recipes, meals, food, shopping }
  for (const { id, payload } of rows) {
    if (!payload) continue
    try {
      const { kind, value }: { kind: string, value: unknown } = JSON.parse(payload)
      const list: unknown[] = record[checkedCollection(nutritionCollections, id, kind, value)]
      list.push(value)
    } catch {
      // A newer app may have written this row. Leave it in storage and show the rest.
    }
  }
  return record
}

// Keep attribution in the same encrypted last-writer-wins value as the plan, outside the portable record.
export function planWrites(rows: Row[], previous: FitnessRecord['plans'], next: FitnessRecord['plans'],
  history: PlanEdit[], source?: Pick<PlanEdit, 'actor' | 'event' | 'at'>) {
  if (!rows.length) return false
  const before = activities(previous)
  const after = activities(next)
  const plans = new Map(next.map(plan => [key('plans', plan.id), plan]))
  const cutoff = Date.now() - reviewWindow
  let edited = false
  for (const row of rows) {
    const plan = plans.get(row.id)
    if (!plan) continue
    const ids = new Set(plan.activities.map(item => item.id))
    for (const old of previous.find(p => p.id === plan.id)?.activities ?? []) {
      if (!after.has(old.id)) ids.add(old.id)
    }
    const edits = history.filter(e => e.removed && e.at >= cutoff && !before.has(e.activityId) &&
      !after.has(e.activityId) && e.before && monday(e.before.date) === plan.weekStart)
    for (const activityId of ids) {
      const old = before.get(activityId)
      const item = after.get(activityId)
      const prior = old && summarize(old)
      const changed = JSON.stringify(prior) !== JSON.stringify(item && summarize(item))
      if (changed && !source) continue
      edits.push(...history.filter(e => e.activityId === activityId && e.at >= cutoff))
      if (changed && source) edits.push({ ...source, activityId, before: prior, removed: !item })
    }
    if (!edits.length) continue
    let recent = edits.sort((a, b) => a.at - b.at).slice(-64)
    const envelope = JSON.parse(row.payload)
    // Drop older summaries before they can make a valid workout too large to save.
    while (recent.length) {
      const payload = JSON.stringify({ ...envelope, edits: recent })
      if (new TextEncoder().encode(payload).length < maxMutationSize - 256) {
        row.payload = payload
        break
      }
      recent = recent.slice(Math.ceil(recent.length / 2))
    }
    if (source && recent.some(e => e.event === source.event)) edited = true
  }
  return edited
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
