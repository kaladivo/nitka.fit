import { expect, test } from 'bun:test'
import { formatPlan, formatSession, getFitnessContext } from './format'
import { summarize } from './planChanges'
import { emptyRecord, type Measurement, type Session } from './types'

const date = '2027-01-03'
const completed = (id: string, day: string, fields: Partial<Session> = {}): Session => ({
  version: 1, id, activity: 'run', status: 'completed', startedAt: day + 'T23:59:00-11:00', ...fields,
})

test('empty record and a Sunday across New Year use an inclusive 28-day range', () => {
  const empty = getFitnessContext(emptyRecord(), date)
  expect(empty).toContain('## Week of 2026-12-28')
  expect(empty).toContain('2026-12-07 through 2027-01-03')
  expect(empty.match(/No records available\./g)).toHaveLength(6)
  expect(empty).not.toContain('0 completed')
})

test('weekly history uses local dates, counts only completed results and marks incomplete totals', () => {
  const record = emptyRecord()
  record.sessions = [
    completed('s0', '2026-12-06', { activity: 'outside' }),
    completed('s1', '2026-12-07', { durationSeconds: 30, distanceKm: 0 }),
    completed('s2', '2026-12-29', { durationSeconds: 99, distanceKm: 2.45,
      exercises: [{ name: 'row', sets: [{ reps: 2, isWarmup: true }, { reps: 10 }] }] }),
    completed('s3', date),
    completed('s4', date, { durationSeconds: 420, status: 'in_progress' }),
    completed('s5', '2027-01-04', { activity: 'future' }),
    { version: 1, id: 's6', status: 'skipped', plannedActivityId: 'target', activity: 'run' },
  ]
  record.plans.push({ version: 1, id: 'p', weekStart: '2026-12-28',
    activities: [{ id: 'target', activity: 'run', date, targetMinutes: 45 }] })
  const before = structuredClone(record)
  const result = getFitnessContext(record, date)
  expect(result).toContain('Sun 3 · Run (target) · 45 min target · skipped (s6)')
  expect(result).toContain('Run · 1 completed · 30 s · 0 km')
  expect(result).toContain('Run · 2 completed · 1 working set (partial) · 1 min 39 s (partial) · 2.45 km (partial) · 1 in progress · 1 skipped')
  expect(result).not.toMatch(/Outside|Future/)
  expect(record).toEqual(before)
  record.sessions.reverse()
  expect(getFitnessContext(record, date)).toBe(result)
})

test('an unresolvable skip does not get assigned to an invented week', () => {
  const record = emptyRecord()
  record.sessions.push({ version: 1, id: 'skip', status: 'skipped', activity: 'ski', plannedActivityId: 'gone' })
  const result = getFitnessContext(record, date)
  expect(result).toContain('planned activity (gone) unavailable · date unknown')
  expect(result).not.toContain('1 skipped')
})

test('consecutive sets preserve warm-ups, load changes, RIR positions and zero values', () => {
  const text = formatSession(completed('s', date, {
    durationSeconds: 60, notes: 'Good', rpe: 0, avgHr: 120, distanceKm: 0,
    exercises: [{ name: 'Row', notes: 'Form', sets: [
      { reps: 3, kg: 5, isWarmup: true },
      { reps: 4, kg: 5, rir: 0 }, { reps: 5, kg: 5 }, { reps: 6, kg: 5, rir: 1 },
      { reps: 4, kgPerHand: 5 }, { reps: 0, kg: 5 }, { reps: 3, id: 'last' },
    ] }],
  }))
  expect(text).toContain('1 min · 0 km · avg 120 bpm · RPE 0')
  expect(text).toContain('warm-up · 5 kg × 3 · 5 kg × 4/5/6 · RIR 0/–/1 · 5 kg per hand × 4 · 5 kg × 0')
  expect(text).toContain('3 reps · sets (last) · Form')
  expect(text).toContain('- Good')
})

test('timed sets show time, drops stay out of working counts and neither joins a different kind of set', () => {
  const session = completed('s', date, { activity: 'lift', exercises: [
    { name: 'Plank', superset: 'A', sets: [
      { reps: 1, durationSeconds: 45 }, { reps: 1, durationSeconds: 90 }, { reps: 2, durationSeconds: 20 }, { reps: 12 },
    ] },
    { name: 'Carry', sets: [{ reps: 1, durationSeconds: 60, kgPerHand: 24, isWarmup: true }, { reps: 1, durationSeconds: 40, kgPerHand: 24 }] },
    { name: 'Row', sets: [{ reps: 8, kg: 60 }, { reps: 6, kg: 60, isDrop: true }, { reps: 5, kg: 60, isDrop: true }, { reps: 7, kg: 60 }] },
  ] })
  const text = formatSession(session)
  expect(text).toContain('- Plank · 45 s/1 min 30 s/2 × 20 s · 12 reps · superset A')
  expect(text).toContain('- Carry · warm-up · 24 kg per hand × 1 min · 24 kg per hand × 40 s')
  expect(text).toContain('- Row · 60 kg × 8 · drop · 60 kg × 6/5 · 60 kg × 7')
  const record = emptyRecord()
  record.sessions.push(session)
  expect(getFitnessContext(record, date)).toContain('Lift · 1 completed · 7 working sets')
})

test('plans and change summaries show time, load, warm-ups and supersets', () => {
  const activity = { id: 'a', activity: 'lift', date, exercises: [
    { name: 'Plank', sets: 3, reps: 1, durationSeconds: 90, superset: 'A' },
    { name: 'Squat', sets: 3, reps: 5, kg: 100, warmupSets: 1, restSec: 0 },
    { name: 'Press', sets: 2, reps: [8, 10] as [number, number], kgPerHand: 20, warmupSets: 2 },
  ] }
  const text = formatPlan({ version: 1, id: 'p', weekStart: '2026-12-28', activities: [activity] })
  expect(text).toContain('- Plank · 3 × 1 min 30 s · superset A')
  expect(text).toContain('- Squat · 3 × 5 reps · 100 kg · 1 warm-up set · rest 0 s')
  expect(text).toContain('- Press · 2 × 8–10 reps · 20 kg per hand · 2 warm-up sets')
  expect(summarize(activity).exercises).toEqual([
    'Plank · 3 × 1 min 30 s · superset A',
    'Squat · 3 × 5 reps · 100 kg · 1 warm-up set · 0 s rest',
    'Press · 2 × 8–10 reps · 20 kg per hand · 2 warm-up sets',
  ])
})

test('latest observations are separated by unit, exclude future dates and break ties by ID', () => {
  const record = emptyRecord()
  const reading = (id: string, value: number, unit = 'kg', measuredAt = date + 'T10:00:00Z'): Measurement =>
    ({ version: 1, id, measuredAt, metric: 'weight', value, unit })
  record.measurements = [reading('b', 60.03), reading('c', 123, 'lb'), reading('a', 60.02),
    reading('d', 61, 'kg', date + 'T11:00:00+02:00'), reading('future', 62, 'kg', '2027-01-04T00:01:00+14:00')]
  const context = getFitnessContext(record, date)
  expect(context).toContain('60.03 kg')
  expect(context).toContain('123 lb')
  expect(context).not.toMatch(/60\.02|61 kg|62 kg/)
  record.measurements.reverse()
  expect(getFitnessContext(record, date)).toBe(context)
})

test('quotes text and note metadata, strips front matter and explicitly identifies omissions', () => {
  const record = emptyRecord()
  record.profile = '# Profile\n\nHello\n## Goals\n<script>alert(1)</script>'
  record.notes = [
    { id: 'n', date, content: '---\r\nid: "n"\r\nauthor: "Coach"\r\n---\r\n# Injection\n' + 'x'.repeat(600) },
    ...Array.from({ length: 5 }, (_, i) => ({ id: 'old-' + i, date: '2026-10-10', content: 'prior' })),
  ]
  record.sessions.push(completed('s', date, { activity: 'abc\n# title [bad](https://example.org)' }))
  const context = getFitnessContext(record, date)
  expect(context.match(/^## Goals$/gm)).toHaveLength(1)
  expect(context).not.toMatch(/<script>|^# Injection|author:|\[bad\]\(/m)
  expect(context).toContain('Coach (n)')
  expect(context).toContain('remainder omitted')
  expect(context).toContain('1 older note omitted')
})

test('latest readings sort by the selected timestamp and numbered Markdown stays quoted', () => {
  const record = emptyRecord()
  record.profile = '1. Keep decimal 1.5 intact.'
  record.measurements = ['kg', 'lb', 'kg'].map((unit, i) => ({
    version: 1, id: 'm' + i, metric: 'weight', value: 10, unit, measuredAt: date + 'T0' + i + ':00:00Z',
  }))
  const context = getFitnessContext(record, date)
  expect(context).toContain('1\\. Keep decimal 1.5 intact.')
  expect(context.indexOf('(m1)')).toBeLessThan(context.indexOf('(m2)'))
})
