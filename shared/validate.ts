import type { ValidateFunction } from 'ajv'
import { monday } from './dates'
import { readNote } from './note'
import * as schemas from './schemas.cjs'
import { emptyRecord, type FitnessRecord, type Note } from './types'

type Kind = 'plans' | 'sessions' | 'measurements' | 'notes'
type Filename = { date: string; id?: string }
const unsafe = /[\\/\x00-\x1f\x7f]/

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function checkData(value: unknown, depth = 0) {
  if (depth > 64) throw new Error('Record nested too deeply')
  if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('Non-finite number')
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        throw new Error('Unsafe property in record')
      }
      checkData(Reflect.get(value, key), depth + 1)
    }
  }
}

function checked<T>(schema: ValidateFunction<T>, data: unknown): T {
  if (!schema(data)) {
    const error = schema.errors?.[0]
    throw new Error(error ? (error.instancePath + ' ' + error.message).trim() : 'Invalid document')
  }
  return data
}

function checkNote(data: unknown): Note {
  if (!object(data) || typeof data.id !== 'string' || !schemas.date(data.date)
      || typeof data.content !== 'string') throw new Error('Invalid note')
  const note = { id: data.id, date: data.date, content: data.content }
  readNote(note)
  return note
}

function checkDate(file: Filename | undefined, date: string) {
  if (file && file.date !== date) throw new Error('Filename date does not match ' + date)
}

function collector() {
  const record = emptyRecord()
  const errors: string[] = []
  const seen = new Set<string>()
  const activities = new Map<string, string>()

  function add(kind: Kind, data: unknown, source: string, file?: Filename) {
    checkData(data)
    if (!object(data)) throw new Error('Expected an object')
    if (kind !== 'notes' && data.version !== 1) {
      throw new Error('Record ' + JSON.stringify(data.id ?? '?') + ' has unsupported version ' +
        (data.version === undefined ? '(missing)' : JSON.stringify(data.version)))
    }
    if (file && kind !== 'plans' && file.id !== data.id) throw new Error('Filename ID mismatch')

    // Reserve identities only after the entire document has passed validation.
    const keys = new Set<string>()
    function unique(type: string, id: unknown) {
      if (typeof id !== 'string' || !id.trim() || unsafe.test(id)) throw new Error('Invalid ' + type + ' ID')
      const key = type + ' ' + id
      if (keys.has(key) || (type !== 'set' && seen.has(key))) throw new Error('Duplicate ' + key)
      keys.add(key)
    }
    unique(kind, data.id)

    if (kind === 'notes') {
      record.notes.push(checkNote(data))
    } else if (kind === 'plans') {
      const plan = checked(schemas.plan, data)
      checkDate(file, plan.weekStart)
      if (monday(plan.weekStart) !== plan.weekStart) throw new Error('Week must start on Monday')
      unique('week', plan.weekStart)
      for (const item of plan.activities) {
        unique('activity', item.id)
        if (monday(item.date) !== plan.weekStart) throw new Error('Activity outside week ' + item.id)
        for (const { reps } of item.exercises ?? []) {
          if (Array.isArray(reps) && reps[0] > reps[1]) throw new Error('Reversed rep range in ' + item.id)
        }
      }
      for (const item of plan.activities) activities.set(item.id, item.date)
      record.plans.push(plan)
    } else if (kind === 'measurements') {
      const reading = checked(schemas.measurement, data)
      checkDate(file, reading.measuredAt.slice(0, 10))
      record.measurements.push(reading)
    } else {
      const session = checked(schemas.session, data)
      for (const exercise of session.exercises ?? []) {
        for (const set of exercise.sets) if (set.id !== undefined) unique('set', set.id)
      }
      const target = session.plannedActivityId && activities.get(session.plannedActivityId)
      const date = session.status === 'skipped' ? target : session.startedAt?.slice(0, 10)
      if (date) checkDate(file, date)
      if (session.plannedActivityId && !target) {
        errors.push(source + ': Unavailable planned activity ' + session.plannedActivityId)
      }
      record.sessions.push(session)
    }
    for (const key of keys) seen.add(key)
  }

  function attempt(source: string, action: () => void) {
    try {
      action()
    } catch (error) {
      errors.push(source + ': ' + (error instanceof Error ? error.message : 'Invalid record'))
    }
  }

  return { record, errors, add, attempt }
}

export function validateRecord(record: FitnessRecord): string[] {
  return parseRecord(record).errors
}

export function parseRecord(record: FitnessRecord) {
  const batch = collector()
  if (!object(record) || typeof record.profile !== 'string' || typeof record.goals !== 'string') {
    return { record: batch.record, errors: ['Invalid profile or goals'] }
  }
  batch.record.profile = record.profile
  batch.record.goals = record.goals
  for (const kind of ['plans', 'sessions', 'measurements', 'notes'] as const) {
    if (!Array.isArray(record[kind])) {
      batch.errors.push('Expected an array of ' + kind)
      continue
    }
    record[kind].forEach((data, index) => {
      const source = kind + '[' + index + ']'
      batch.attempt(source, () => batch.add(kind, data, source))
    })
  }
  return { record: batch.record, errors: batch.errors }
}

export function parseFiles(files: { path: string; content: string }[]) {
  const batch = collector()
  const documents = new Set<string>()
  const sessions: (() => void)[] = []
  for (const { path, content } of files) {
    batch.attempt(path, () => {
      const parts = path.split('/')
      if (parts.some(part => !part || part === '.' || part === '..' || unsafe.test(part))) {
        throw new Error('Unsafe path')
      }
      const name = parts.pop()!
      const folder = parts.pop()
      if (name === 'CONTEXT.md') return
      if (name === 'PROFILE.md' || name === 'GOALS.md') {
        if (documents.has(name)) throw new Error('Duplicate document')
        documents.add(name)
        batch.record[name === 'PROFILE.md' ? 'profile' : 'goals'] = content
        return
      }

      const match = /^(\d{4}-\d\d-\d\d)(?:-(.+))?\.(json|md)$/.exec(name)
      if (!match || !schemas.date(match[1])) throw new Error('Invalid record filename or date')
      const [, date, id, extension] = match
      if (extension === 'md') {
        if (!id || (folder && folder !== 'notes')) throw new Error('Invalid note path')
        batch.add('notes', { date, id, content }, path)
        return
      }

      let data: unknown
      try {
        data = JSON.parse(content.replace(/^\uFEFF/, ''))
      } catch {
        throw new Error('Invalid JSON')
      }
      const kind = folder ?? (!id ? 'plans' : object(data) && 'measuredAt' in data ? 'measurements' : 'sessions')
      if ((kind !== 'plans' && kind !== 'sessions' && kind !== 'measurements') ||
          (kind === 'plans') !== !id) throw new Error('Invalid JSON record path')
      const add = () => batch.add(kind, data, path, { date, id })
      if (kind === 'sessions') sessions.push(() => batch.attempt(path, add))
      else add()
    })
  }
  // Skips use the planned date, even if the session file came first.
  for (const add of sessions) add()
  return { record: batch.record, errors: batch.errors, documents }
}
