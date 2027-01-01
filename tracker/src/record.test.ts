import { shoppingId } from '../../shared/food'
import { latestMeasurements, measurementOrder } from '../../shared/format'
import { expect, test } from 'bun:test'
import { strFromU8, unzipSync } from 'fflate'
import { emptyRecord, type Activity } from '../../shared/types'
import { parseFiles, validateRecord } from '../../shared/validate'
import { archive } from './export'
import { workoutSnapshot } from './workoutSnapshot'
import { actual, entries, meditationProgress, ongoingSessions, planEntries, schedule, timestamp, upsert } from './record'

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
  expect(entries(record)).toEqual([{ activity: item, date: item.date, session: completed,
    meditation: { seconds: 100, target: 1200, latest: completed } }])
  const local = new Date(2026, 9, 25, 0, 1, 0)
  expect(timestamp(local)).toStartWith('2026-10-25T00:01:00')
  expect(Date.parse(timestamp(local))).toBe(local.getTime())
})

test('Plan groups meditation by day and opens the live sitting while Record keeps each sitting', () => {
  const morning = {
    version: 1, id: 'am', activity: item.activity, plannedActivityId: item.id,
    startedAt: '2026-12-27T08:00:00Z', status: 'completed', durationSeconds: 600,
  } as const
  const evening = { ...morning, id: 'pm', startedAt: '2026-12-27T18:00:00Z', durationSeconds: 723 }
  const yesterday = { ...morning, id: 'prior', startedAt: '2026-12-26T08:00:00Z' }
  const record = { ...emptyRecord(), plans: schedule([], item), sessions: [evening, morning, yesterday] }
  const history = entries(record)
  expect(history).toHaveLength(3)
  const plan = planEntries(history)
  expect(plan.map(entry => entry.session?.id)).toEqual(['pm', 'prior'])
  expect(plan.map(entry => meditationProgress(entry.meditation!))).toEqual([
    '22 min 3 s done · Goal reached', '10 min done · 10 min left',
  ])
  const live = { ...morning, id: 'live', status: 'in_progress' as const }
  const [active] = planEntries(entries({ ...record, sessions: [live, evening] }))
  expect(active.session).toBe(live)
  expect(active.meditation?.seconds).toBe(723)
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
  record.recipes = [{ version: 1, id: 'r', name: 'Guláš', servings: 4, ingredients: [{ name: 'Onion', amount: 2 }], steps: [] }]
  record.meals = [{ version: 1, id: 'p', date: item.date, name: 'Guláš', recipeId: 'r' }]
  record.food = [{ version: 1, id: 'f', eatenAt: timestamp(), name: 'Tea' }]
  record.shopping = [{ version: 1, id: shoppingId('2026-12-21', 'Half/half'), weekStart: '2026-12-21', name: 'Half/half', extra: true }]
  const files = Object.entries(unzipSync(archive(record))).map(([path, bytes]) => ({ path, content: strFromU8(bytes) }))
  expect(files).toHaveLength(10)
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

test('the banner includes only open sessions across weeks and prioritizes running timers', () => {
  const base = { version: 1 as const, activity: 'run', status: 'in_progress' as const }
  const paused = { ...base, id: 'paused', startedAt: '2026-12-27T12:00:00Z', nitkaLive: { since: null } }
  const record = emptyRecord()
  record.plans = schedule([], item)
  record.sessions = [
    paused,
    { ...base, id: 'done', status: 'completed', startedAt: '2026-12-27T10:00:00Z' },
    { ...base, id: 'old', startedAt: '2026-12-15T08:30:00+02:00' },
    { ...base, id: 'new', startedAt: '2026-12-15T07:00:00Z' },
    { ...base, id: 'skip', status: 'skipped' },
  ]
  expect(ongoingSessions(entries(record)).map(x => x.session.id)).toEqual(['new', 'old', 'paused'])
  record.sessions = [{ ...paused, status: 'completed' }]
  expect(ongoingSessions(entries(record))).toEqual([])
})

test('extension snapshot follows the active timer and leaves out workout contents', () => {
  const record = emptyRecord()
  const startedAt = '2026-12-19T10:00:00+01:00'
  const session = {
    version: 1, id: 'a', activity: 'strength', notes: 'private', status: 'in_progress', startedAt,
    durationSeconds: 30, nitkaLive: { since: null, remainderMs: 111, restEnd: 100, added: [] },
  } as const
  record.sessions.push(session)
  expect(JSON.parse(JSON.stringify(workoutSnapshot(record)))).toEqual({
    version: 1, id: 'a', startedAt, durationSeconds: 30, since: null, remainderMs: 111, restEnd: 100,
  })
  const running = { ...session, id: 'b', nitkaLive: { since: 20 } }
  record.sessions.push(running)
  expect(workoutSnapshot(record)?.id).toBe('b')
  for (const entry of record.sessions) entry.status = 'completed'
  expect(workoutSnapshot(record)).toBeNull()
})
