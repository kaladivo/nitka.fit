import { expect, test } from 'bun:test'
import { emptyRecord, type Session } from '../../../shared/types'
import { previousSets, setsFor, steps, type LiveSession } from '../live/model'
import { lookup, search } from '../../../shared/exercises'
import { exerciseHistory, linkExercise } from './library'

test('search suggests variants but only exact names and aliases resolve to a demo', () => {
  const bench = lookup(' bench PRESS ')
  expect(bench?.video).toBe('barbell-bench-press')
  expect(bench).toBe(search('bench press')[0])
  expect(search('dumbbell chest', true).map(item => item.name)).toContain('Dumbbell Bench Press')
  expect(lookup('Paused bench press')).toBeUndefined()
  expect(lookup('RDL')?.name).toBe('Romanian Deadlift')
})

test('history groups aliases by session and keeps warm-ups out of the next working set', () => {
  const warmup = { reps: 12, kg: 20, isWarmup: true }
  const work = { reps: 8, kg: 70 }
  const session: Session = {
    version: 1, id: 'a', activity: 'strength', status: 'completed', startedAt: '2026-03-01T10:00:00Z',
    exercises: [
      { name: 'Bench press', sets: [warmup] },
      { name: 'Dumbbell bench press', sets: [{ reps: 10, kgPerHand: 20 }] },
      { name: 'Barbell Bench Press', sets: [work] },
    ],
  }
  const sessions: Session[] = [session,
    { ...session, id: 'b', startedAt: '2026-03-03T10:00:00Z', exercises: session.exercises?.slice(0, 1) },
    { ...session, id: 'c', status: 'in_progress' },
  ]
  expect(exerciseHistory(sessions, { name: 'Bench press' }).map(entry => entry.sets)).toEqual([[warmup], [warmup, work]])
  expect(previousSets(sessions, { name: 'Bench press' })).toEqual([work])
  expect(setsFor({ ...session, status: 'in_progress' }, { name: 'Bench press' })).toEqual([work])
})

test('explicit IDs win over names, while unknown IDs fall back to aliases', () => {
  const exerciseId = lookup('Bench press')!.id
  const press = { name: 'My paused press', exerciseId }
  const work = { reps: 6, kg: 55 }
  const legacy = { reps: 4, kg: 62 }
  const session: Session = {
    version: 1, id: 'a', activity: 'strength', status: 'completed', startedAt: '2026-03-01T10:00:00Z',
    exercises: [
      { ...press, sets: [work] },
      { name: 'Bench press', exerciseId: lookup('RDL')!.id, sets: [{ reps: 5 }] },
      { name: 'Bench press', exerciseId: 'unknown', sets: [legacy] },
      { name: press.name, sets: [{ reps: 7 }] },
    ],
  }
  expect(exerciseHistory([session], { name: 'Barbell Bench Press' })[0].sets).toEqual([work, legacy])
  expect(previousSets([session], press)).toEqual([work, legacy])
  expect(setsFor(session, press)).toEqual([work, legacy])
  expect(setsFor(session, { name: press.name })).toEqual([{ reps: 7 }])
})

test('linking and unlinking keep the workout label, live state and sets without changing other workouts', () => {
  const record = emptyRecord()
  const target = { name: 'My paused press', sets: 2, reps: 8, notes: 'Slow eccentric' }
  const other = { ...target, exerciseId: lookup('Dumbbell Bench Press')!.id }
  const activity = { id: 'a', date: '2026-03-01', activity: 'strength', exercises: [target, other] }
  const result = { name: target.name.toUpperCase(), sets: [{ id: 'set', reps: 8, kg: 40 }] }
  const session: LiveSession = {
    version: 1, id: 's', activity: 'strength', status: 'in_progress', plannedActivityId: 'a',
    exercises: [result], nitkaLive: { added: [target], since: null },
  }
  record.plans.push({ version: 1, id: 'p', weekStart: activity.date, activities: [activity, { ...activity, id: 'b' }] })
  record.sessions.push(session, { ...session, id: 't', plannedActivityId: 'b' })
  const scope = { activityId: 'a', sessionId: 's' }
  const exerciseId = lookup('Bench press')!.id
  const linked = linkExercise(record, target, exerciseId, scope)
  expect(linked.plans[0].activities[0].exercises).toEqual([{ ...target, exerciseId }, other])
  expect(linked.plans[0].activities[1]).toBe(record.plans[0].activities[1])
  expect<LiveSession>(linked.sessions[0]).toEqual({ ...session, exercises: [{ ...result, exerciseId }],
    nitkaLive: { added: [{ ...target, exerciseId }], since: null } })
  expect(linked.sessions[1]).toBe(record.sessions[1])
  expect(linkExercise(linked, { ...target, exerciseId }, undefined, scope)).toEqual(record)
})

test('linking and unlinking reconcile a single planned movement and its logged sets', () => {
  const bench = lookup('Bench press')!.id
  const other = lookup('Dumbbell Bench Press')!.id
  for (const [planId, logId] of [[bench, undefined], [undefined, bench], [bench, other]]) {
    const record = emptyRecord()
    const planned = { name: 'My press', exerciseId: planId, sets: 2, reps: 8 }
    const row = { ...planned, name: 'My row', exerciseId: other }
    const activity = { id: 'a', date: '2026-03-01', activity: 'strength', exercises: [planned, row] }
    const result = { name: 'MY PRESS', exerciseId: logId, sets: [{ reps: 8 }] }
    const unrelated = { ...result, name: row.name, exerciseId: other }
    record.plans.push({ version: 1, id: 'p', weekStart: activity.date, activities: [activity] })
    record.sessions.push({ version: 1, id: 's', plannedActivityId: 'a', activity: 'strength', status: 'in_progress',
      exercises: [result, unrelated] })
    const scope = { activityId: 'a', sessionId: 's' }
    const current = steps(activity, record.sessions[0])[0]
    const cleared = linkExercise(record, current, undefined, scope)
    const updated = cleared.plans[0].activities[0]
    expect(updated.exercises?.[0].exerciseId).toBeUndefined()
    expect(cleared.sessions[0].exercises?.[0].exerciseId).toBeUndefined()
    expect(steps(updated, cleared.sessions[0])[0].exerciseId).toBeUndefined()
    expect(updated.exercises?.[1]).toBe(row)
    expect(cleared.sessions[0].exercises?.[1]).toBe(unrelated)
    const linked = linkExercise(record, planned, bench, scope)
    expect(linked.plans[0].activities[0].exercises?.[0].exerciseId).toBe(bench)
    expect(linked.sessions[0].exercises?.[0]).toEqual({ ...result, exerciseId: bench })
  }
})
