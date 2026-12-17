import { latestMeasurements, measurementOrder } from '../../shared/format'
import { expect, test } from 'bun:test'
import { strFromU8, unzipSync } from 'fflate'
import { emptyRecord, type Activity } from '../../shared/types'
import { parseFiles, validateRecord } from '../../shared/validate'
import { archive } from './export'
import { actual, entries, schedule, timestamp, upsert } from './record'

const item: Activity = { id: 'a', activity: 'meditation', date: '2026-12-27', targetMinutes: 20 }

test('daily planning through New Year keeps the other days and IDs intact after one move', () => {
  const plans = schedule([], item, 8)
  const before = plans.flatMap(p => p.activities)
  expect(before.map(a => a.date)).toEqual([
    '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30',
    '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03',
  ])
  const after = schedule(plans, { ...item, date: '2027-01-02' })
  expect(after.flatMap(p => p.activities).slice(0, -1)).toEqual(before.slice(1))
  expect(after.flatMap(p => p.activities).at(-1)?.id).toBe(item.id)
  expect(validateRecord({ ...emptyRecord(), plans: after })).toEqual([])
})

test('retries update one session and preserve the original time in local calendar dates', () => {
  const record = emptyRecord()
  record.plans = schedule([], item)
  record.sessions = [{
    version: 1, id: 's1', activity: item.activity, plannedActivityId: item.id,
    status: 'in_progress', startedAt: '2026-12-27T23:15:00-03:00',
  }]
  const completed = { ...record.sessions[0], status: 'completed' as const, durationSeconds: 100 }
  record.sessions = upsert(upsert(record.sessions, completed), completed)
  expect(entries(record)).toEqual([{ activity: item, date: item.date, session: completed }])
  const local = new Date(2026, 9, 25, 0, 1, 0)
  expect(timestamp(local)).toStartWith('2026-10-25T00:01:00')
  expect(Date.parse(timestamp(local))).toBe(local.getTime())
})

test('app ZIP imports in the protocol viewer with a skip and an international note ID', () => {
  const record = emptyRecord()
  record.profile = '# Předvolby'
  record.goals = 'Run on Sunday'
  record.plans = schedule([], item)
  record.sessions = [{ version: 1, id: 's1', activity: item.activity, status: 'skipped', plannedActivityId: item.id, startedAt: '2026-12-28T07:00:00Z' }]
  expect(entries(record)[0].date).toBe(item.date)
  record.notes = [{ id: 'čtení 50%', date: item.date, content: '---\nid: čtení 50%\n---\nRested.' }]
  record.measurements = [{ version: 1, id: 'm', metric: 'weight', unit: 'kg', value: 79.5, measuredAt: timestamp() }]
  const files = Object.entries(unzipSync(archive(record))).map(([path, bytes]) => ({ path, content: strFromU8(bytes) }))
  expect(files).toHaveLength(6)
  expect(parseFiles(files)).toMatchObject({ errors: [], record })
  record.notes[0].id = '../../unsafe'
  expect(() => archive(record)).toThrow()
})

test('session totals count working sets and only show final durations', () => {
  const session = {
    version: 1 as const, id: 's1', activity: 'strength', durationSeconds: 120,
    exercises: [{ name: 'Bench press', sets: [{ reps: 12, isWarmup: true }, { reps: 10 }] }],
  }
  expect(actual({ ...session, status: 'in_progress' })).toBe('1 set')
  expect(actual({ ...session, status: 'completed' })).toBe('1 set · 2 min')
})

test('latest readings keep each metric and unit distinct and compare instants across offsets', () => {
  const weight = { version: 1 as const, metric: 'Weight', unit: 'kg', value: 76, measuredAt: '2026-12-16T22:00:00Z' }
  const readings = [
    { ...weight, id: 'newer' },
    { ...weight, id: 'older', measuredAt: '2026-12-17T01:00:00+05:00' },
    { ...weight, id: 'other-unit', unit: 'lb' },
    { ...weight, id: 'other-metric', metric: 'Lean mass' },
  ]
  expect(latestMeasurements(readings).map(r => r.id)).toEqual(['newer', 'other-metric', 'other-unit'])
  expect([...readings].sort(measurementOrder)[0].id).toBe('older')
  expect(readings).toHaveLength(4)
})
