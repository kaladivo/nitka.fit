import { expect, test } from 'bun:test'
import { emptyRecord } from './types'
import { parseFiles, validateRecord } from './validate'

const date = '2026-12-17'
const weekStart = '2026-12-14'
const activity = { id: 'a', activity: 'run', date }
const plan = { version: 1, id: 'p', weekStart, activities: [activity] } as const
const session = { version: 1, id: 's', activity: 'run', status: 'completed', startedAt: date + 'T00:01:00+05:30' } as const
const reading = { version: 1, id: 'm', metric: 'x', unit: 'y', value: 0, measuredAt: session.startedAt } as const
const planFile = 'plans/' + weekStart + '.json'
const sessionFile = 'sessions/' + date + '-s.json'
const readingFile = 'measurements/' + date + '-m.json'
const noteFile = 'notes/' + date + '-n.md'
const json = (path: string, value: unknown) => ({ path, content: JSON.stringify(value) })

test('rejects invalid records in isolation and never fetches a supplied schema', () => {
  const valid = { ...reading, $schema: 'https://invalid.invalid/untrusted', extra: { custom: true } }
  const bad = [
    json(sessionFile, { ...session, version: 2 }),
    json(sessionFile, { ...session, version: undefined }),
    json(sessionFile, { ...session, version: '1' }),
    json(sessionFile, { ...session, startedAt: date + 'T00:10:00' }),
    json(sessionFile, { ...session, startedAt: '2026-02-29T11:10:00Z' }),
    json(sessionFile, { ...session, status: 'skipped' }),
    json(sessionFile, { ...session, durationSeconds: -1 }),
    json(sessionFile, { ...session, id: 'other' }),
    json(sessionFile, { ...session, exercises: [{ name: 'row', sets: [{ reps: 1, kg: 5, kgPerHand: 5 }] }] }),
    json(readingFile, { ...reading, value: '10' }),
    json(readingFile, { ...reading, measuredAt: '2026-12-16T22:00:00Z' }),
    json(planFile, { ...plan, weekStart: '2026-12-07' }),
    json(planFile, { ...plan, activities: [activity, activity] }),
    json(planFile, { ...plan, activities: [{ ...activity, date: '2026-12-21' }] }),
    json(planFile, { ...plan, activities: [{ ...activity, exercises: [{ name: 'row', reps: [10, 2], sets: 2 }] }] }),
    json('2026-12-15.json', { ...plan, weekStart: '2026-12-15' }),
    json(planFile, null), json(planFile, []), json(planFile, 'abc'),
    { path: planFile, content: '{' },
    { path: sessionFile, content: JSON.stringify(session).replace('}', ',"__proto__":{"bad":true}}') },
    { path: sessionFile, content: JSON.stringify(session).replace('}', ',"value":1e999}') },
    json('../' + planFile, plan), json('other/' + planFile.split('/')[1], plan),
    { path: 'notes/2026-02-29-n.md', content: 'Invalid date' },
    { path: noteFile, content: '---\nid: wrong\n---\n' },
    { path: noteFile, content: '---\ndate: 2026-12-15\n---\n' },
    { path: noteFile, content: '---\nid: n\nid: n\n---\n' },
    { path: noteFile, content: '---\nid: n\n' },
  ]
  const { errors, record } = parseFiles([...bad, json(readingFile, valid), json(sessionFile, session)])
  expect(errors).toHaveLength(bad.length)
  expect(errors.join()).toContain('"s" has unsupported version 2')
  expect(errors.join()).toContain('missing')
  expect(record).toEqual({ ...emptyRecord(), measurements: [valid], sessions: [session] })
})

test('links resolve across file order, partial imports retain sessions, and skips use the planned date', () => {
  const skip = json(sessionFile, { ...session, status: 'skipped', plannedActivityId: 'a', startedAt: undefined })
  const partial = parseFiles([skip])
  expect(partial.errors[0]).toContain(sessionFile)
  expect(partial.record.sessions).toHaveLength(1)
  expect(validateRecord(partial.record)[0]).toContain('activity a')
  expect(parseFiles([skip, json(planFile, plan)]).errors).toEqual([])
  const wrongDay = parseFiles([{ ...skip, path: '2026-12-18-s.json' }, json(planFile, plan)])
  expect(wrongDay.errors).toHaveLength(1)
  expect(wrongDay.record.sessions).toHaveLength(0)
})

test('identity checks protect whole documents, weeks, activities and logged sets', () => {
  const item = { id: 'set-1', reps: 1 }
  const duplicate = { ...session, exercises: [{ name: 'row', sets: [item, item] }] }
  const inputs = [
    { path: 'PROFILE.md', content: '' }, json(planFile, plan),
    json(sessionFile, session), json(readingFile, reading), { path: noteFile, content: 'ok' },
  ]
  const parsed = parseFiles([...inputs, ...inputs])
  expect(parsed.errors).toHaveLength(inputs.length)
  expect(validateRecord(parsed.record)).toEqual([])
  expect(parseFiles([json(sessionFile, duplicate)]).errors[0]).toContain('Duplicate set')
  const logged = { ...session, exercises: [{ name: 'row', sets: [item] }] }
  expect(validateRecord({ ...emptyRecord(), sessions: [logged, { ...logged, id: 'later' }] })).toEqual([])
  const other = { ...plan, id: 'different', weekStart: '2026-12-21', activities: [{ ...activity, date: '2026-12-21' }] }
  expect(validateRecord({ ...parsed.record, plans: [...parsed.record.plans, other] })[0]).toContain('Duplicate activity')
  expect(validateRecord({ ...parsed.record, plans: [...parsed.record.plans, { ...other, weekStart }] })[0]).toContain('Duplicate week')
})

test('plan and session exercise IDs must be nonempty strings but may refer to a newer catalog', () => {
  function records(exerciseId: unknown) {
    const exercise = { name: 'Press', exerciseId }
    const planned = { ...activity, exercises: [{ ...exercise, sets: 2, reps: 8 }] }
    return parseFiles([
      json(planFile, { ...plan, activities: [planned] }),
      json(sessionFile, { ...session, exercises: [{ ...exercise, sets: [{ reps: 8 }] }] }),
    ])
  }
  for (const invalid of ['', 123]) expect(records(invalid).errors).toHaveLength(2)
  const { record, errors } = records('future-press')
  expect(errors).toEqual([])
  expect(record.plans[0].activities[0].exercises?.[0].exerciseId).toBe('future-press')
  expect(record.sessions[0].exercises?.[0].exerciseId).toBe('future-press')
})

test('timed, drop and planned load fields are optional but checked when present', () => {
  const exercise = { name: 'Carry', sets: 2, reps: 1, durationSeconds: 40, kgPerHand: 24, warmupSets: 1 }
  const set = { reps: 1, durationSeconds: 40, kgPerHand: 24, isDrop: true, completedAt: session.startedAt }
  const planned = (fields = {}) =>
    json(planFile, { ...plan, activities: [{ ...activity, exercises: [{ ...exercise, ...fields }] }] })
  const logged = (fields = {}) =>
    json(sessionFile, { ...session, exercises: [{ name: 'Carry', superset: 'A', sets: [{ ...set, ...fields }] }] })
  expect(parseFiles([planned(), logged()]).errors).toEqual([])
  for (const file of [
    planned({ durationSeconds: 0 }), planned({ kg: 48 }), planned({ warmupSets: -1 }), planned({ reps: undefined }),
    logged({ durationSeconds: 0 }), logged({ isDrop: 'yes' }), logged({ completedAt: date + 'T10:00:00' }), logged({ reps: undefined }),
  ]) expect(parseFiles([file]).errors).toHaveLength(1)
})
