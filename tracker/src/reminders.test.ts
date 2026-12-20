import { expect, test } from 'bun:test'
import { emptyRecord, type Session } from '../../shared/types'
import { entries, schedule } from './record'
import { reminderDestination, reminderSnapshot, unchangedPlan } from './reminders'
import { toggleTimer } from './live/model'

const today = '2026-12-20'
const run = { id: 'run', date: today, activity: 'running', targetKm: 5 }
const second = { id: 'b', date: today, activity: 'strength' }
const record = { ...emptyRecord(), plans: schedule([], run) }
const scheduled = { date: today, activity: run.id }
const session: Session = { id: 's', version: 1, plannedActivityId: run.id, activity: 'running',
  status: 'in_progress', startedAt: today + 'T09:00:00Z' }

test('one request per planned day, limited to 14 local dates', () => {
  const plans = schedule(schedule([], run, 20), second)
  const { days } = reminderSnapshot({ ...record, plans }, today)
  expect(days).toHaveLength(14)
  expect(days[0].ids).toEqual(['b', 'run'])
  expect(days.at(-1)?.date).toBe('2027-01-02')
  const all = entries({ ...record, plans })
  expect(reminderDestination(all, { date: today }, 'nitka.plan', today)).toEqual({ action: 'plan' })
  expect(reminderDestination(all, scheduled, 'nitka.start', today)).toBeUndefined()
  expect(reminderDestination(entries(record), { date: today }, 'nitka.plan', today)).toBeUndefined()
  expect(reminderDestination([], { date: today }, 'nitka.plan', today)).toBeUndefined()
})

test('linked sessions supersede scheduled alerts, including skips and duplicates', () => {
  for (const status of ['completed', 'skipped', 'in_progress'] as const) {
    const current = { ...record, sessions: [{ ...session, status }] }
    expect(reminderSnapshot(current, today).days).toEqual([])
    expect(reminderDestination(entries(current), scheduled, 'nitka.start', today)).toBeUndefined()
    expect(unchangedPlan(record, run)(current)).toBe(false)
  }
})

test('start and move only the original activity and protect both weeks from concurrent edits', () => {
  const next = '2026-12-21'
  const other = { ...second, date: next }
  const moved = { ...record, plans: schedule(record.plans, { ...run, date: next }) }
  const all = entries(record)
  expect(reminderDestination(all, scheduled, 'nitka.start', today)?.action).toBe('start')
  expect(reminderDestination(all, scheduled, 'nitka.move', today)?.action).toBe('move')
  expect(reminderDestination(all, scheduled, 'nitka.start', next)).toBeUndefined()
  expect(reminderDestination(entries(moved), scheduled, 'nitka.start', today)).toBeUndefined()
  expect(reminderDestination([], scheduled, 'nitka.start', today)).toBeUndefined()
  expect(reminderSnapshot(moved, today).days[0]).toMatchObject({ date: next, ids: ['run'] })
  const valid = unchangedPlan(record, run, next)
  expect(valid(record)).toBe(true)
  expect(valid({ ...record, plans: schedule(record.plans, other) })).toBe(false)
  expect(valid(moved)).toBe(false)
})

test('a cross-week move merges reminders and preserves the original activity ID', () => {
  const date = '2026-12-22'
  const existing = schedule(record.plans, { ...second, date })
  const plans = schedule(existing, { ...run, date })
  const moved = { ...record, plans }
  const { days } = reminderSnapshot(moved, today)
  expect(days).toEqual([{ date, ids: ['b', 'run'], title: '2 activities planned', body: 'Strength · Running' }])
  expect(reminderDestination(entries(moved), scheduled, 'nitka.move', today)).toBeUndefined()
  expect(reminderDestination(entries(moved), { date }, 'nitka.plan', date)).toEqual({ action: 'plan' })
  const started = { ...moved, sessions: [session] }
  expect(reminderSnapshot(started, today).days[0].ids).toEqual(['b'])
  expect(reminderDestination(entries(started), { date }, 'nitka.plan', date)).toBeUndefined()
})

test('paused actions require the same still-paused session and a tap does not resume', () => {
  const paused = toggleTimer(session)
  const target = { session: session.id }
  const all = entries({ ...record, sessions: [paused] })
  expect(reminderDestination(all, target, 'nitka.finish')?.action).toBe('finish')
  expect(reminderDestination(all, target, 'nitka.resume')?.action).toBe('resume')
  expect(reminderDestination(all, target, 'default')?.action).toBe('live')
  expect(reminderDestination(entries({ ...record, sessions: [session] }), target, 'nitka.finish')).toBeUndefined()
  expect(reminderDestination(all, { session: 'other' }, 'nitka.resume')).toBeUndefined()
})
