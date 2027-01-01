import { expect, test } from 'bun:test'
import { emptyRecord, type Activity, type Session } from '../../../shared/types'
import { schedule, timestamp } from '../record'
import { activeWorkout, applyControl, workoutCard, type Workout } from './activity'
import { leadIn, seconds, startHold, steps, swap, type LiveSession } from './model'
import { commitPending, keepCopy, reconcile, workoutGuard } from './reconcile'

const now = Date.parse('2026-03-01T10:00:00Z')
const press = { name: 'Bench press', sets: 2, reps: 8, superset: 'A' }
const activity: Activity = {
  activity: 'strength', id: 'a', date: '2026-03-01', exercises: [press, { ...press, name: 'Row', reps: 10, restSec: 60 }],
}
const session: Session = {
  version: 1, id: 's', plannedActivityId: 'a', activity: 'strength', startedAt: new Date(now).toISOString(), status: 'in_progress',
}
const previous: LiveSession = {
  ...session, id: 'prior', status: 'completed', startedAt: '2026-02-20T08:00:00Z',
  exercises: [
    { name: 'Bench press', sets: [{ reps: 5, kg: 20, isWarmup: true }, { reps: 7, kg: 80, rir: 2 }] },
    { name: 'DB press', sets: [{ reps: 9, kgPerHand: 24 }] },
  ],
}
const record = { ...emptyRecord(), plans: schedule([], activity), sessions: [session, previous] }
const workout = activeWorkout(record)!
const first = applyControl(workout, 'log', 'press', now + 1200)!
const row = { ...workout, session: first }
const resting = { ...workout, session: applyControl(row, 'log', 'row', now + 5100)! }

test('a quick log uses the displayed working set and rotates before resting', () => {
  expect(workoutCard(workout, now)).toMatchObject({ title: 'Bench press', set: '80 kg × 7', undo: false })
  expect(JSON.parse(JSON.stringify(first.exercises![0].sets))).toEqual([{ reps: 7, id: 'press', kg: 80, completedAt: timestamp(new Date(now + 1200)) }])
  expect(workoutCard(row, now + 1200)).toMatchObject({ title: 'Row', set: '10 reps', undo: true, rest: undefined })
  expect(applyControl(row, 'log', 'press', now + 2000)).toBeUndefined()
  expect(workoutCard(resting, now + 5100).rest).toBe(65)
  const undo = applyControl(resting, 'undo', 'undo', now + 6000)!
  expect(undo).toMatchObject({ durationSeconds: 6, nitkaLive: { since: now + 6000 } })
  expect(workoutCard({ ...workout, session: undo }, now + 6100)).toMatchObject({ title: 'Row', undo: false, rest: undefined })
})

test('paused rest is frozen, and skip or expiration invalidates extensions', () => {
  const change = (w: Workout, action: string, offset: number) => ({ ...w, session: applyControl(w, action, action + offset, now + offset)! })
  const longer = change(resting, 'extend', 6000)
  expect(longer.session.nitkaLive?.restEnd).toBe(80)
  const paused = change(longer, 'pause', 8000)
  expect(seconds(paused.session, now + 30000)).toBe(8)
  for (const action of ['log', 'extend', 'skip', 'pause', 'undo']) expect(change(paused, action, 9000).session).toBeUndefined()
  const resumed = change(paused, 'resume', 30000)
  expect(change(resumed, 'extend', 102000).session).toBeUndefined()
  expect(change(resumed, 'log', 101000).session).toBeUndefined()
  const skipped = change(resumed, 'skip', 32000)
  expect(change(skipped, 'extend', 33000).session).toBeUndefined()
  const last = change(change(skipped, 'log', 34000), 'log', 36000)
  expect(workoutCard(last, now + 36000)).toMatchObject({ done: true, undo: true })
  expect(last.session.status).toBe('in_progress')
  expect(change(last, 'log', 40000).session).toBeUndefined()
  expect(change(last, 'undo', 40000).session.nitkaLive?.restEnd).toBe(0)
})

test('a timed set starts after the lead-in and logs the time actually held', () => {
  const plank = { name: 'Plank', sets: 2, reps: 1, durationSeconds: 45, restSec: 30 }
  const ready: Workout = { activity: { ...activity, exercises: [plank] }, session, history: {} }
  const change = (w: Workout, action: string, offset: number) => ({ ...w, session: applyControl(w, action, action + offset, now + offset)! })
  expect(workoutCard(ready, now)).toMatchObject({ set: '00:45', timed: true, hold: undefined, holdTarget: undefined })
  expect(change(ready, 'stop', 1000).session).toBeUndefined()
  const holding = change(ready, 'start', 10000)
  const start = 10 + leadIn
  expect(workoutCard(holding, now + 11000)).toMatchObject({ hold: start, holdTarget: 45, rest: undefined, clock: now })
  for (const action of ['start', 'log']) expect(change(holding, action, 20000).session).toBeUndefined()
  const early = change(holding, 'stop', 12000)
  expect(early.session.exercises).toBeUndefined()
  expect(workoutCard(early, now + 12000)).toMatchObject({ timed: true, hold: undefined, undo: false })
  const paused = change(holding, 'pause', 25000)
  expect(change(paused, 'stop', 26000).session).toBeUndefined()
  const logged = change(change(paused, 'resume', 85000), 'stop', 125000)
  expect(logged.session.exercises![0].sets).toMatchObject([{ reps: 1, durationSeconds: 65 - start, completedAt: timestamp(new Date(now + 125000)) }])
  expect(workoutCard(logged, now + 125000)).toMatchObject({ detail: 'Set 2/2', hold: undefined, rest: 95, undo: true })
  expect(change(logged, 'start', 126000).session).toBeUndefined()
  expect(change(logged, 'start', 156000).session.nitkaLive?.hold?.start).toBe(96 + leadIn)
  expect(applyControl(workout, 'start', 'reps', now)).toBeUndefined()
})

test('a running hold keeps its target and stop button with a long label or no planned set left', () => {
  const carry = { name: "Farmer's carry", sets: 1, reps: 1, durationSeconds: 45, kgPerHand: 22.5 }
  const ready: Workout = { activity: { ...activity, exercises: [carry] }, session, history: {} }
  expect(workoutCard(ready, now).set).toBeUndefined()
  const held = startHold(session, steps(ready.activity, session)[0], { reps: 1, durationSeconds: 45, kgPerHand: 22.5 }, now)
  expect(workoutCard({ ...ready, session: held }, now)).toMatchObject({ set: '22.5 kg/hand × 00:45', hold: leadIn, holdTarget: 45 })
  const assisted = { ...held, exercises: [{ name: carry.name, sets: [{ reps: 1, durationSeconds: 40 }] }] }
  const late = { ...ready, session: assisted }
  expect(workoutCard(late, now)).toMatchObject({ title: carry.name, hold: leadIn, holdTarget: 45 })
  expect(applyControl(late, 'stop', 'mine', now + 35000)!.exercises![0].sets).toMatchObject([{}, { id: 'mine', durationSeconds: 30, kgPerHand: 22.5 }])
})

test('warm-up and drop sets are labelled without using up the planned sets', () => {
  const squat = { name: 'Squat', sets: 2, reps: 5, kg: 100, warmupSets: 1 }
  const slot = JSON.stringify(['squat', 0])
  const warming: Workout = { activity: { ...activity, exercises: [squat] }, session, history: {} }
  expect(workoutCard(warming, now)).toMatchObject({ detail: 'Warm-up', progress: 'W', set: '50 kg × 8', timed: false })
  const warm = { ...warming, session: applyControl(warming, 'log', 'warm', now + 1000)! }
  expect(warm.session.exercises![0].sets).toMatchObject([{ id: 'warm', isWarmup: true }])
  expect(workoutCard(warm, now + 1000)).toMatchObject({ detail: 'Set 1/2', progress: '1/2', set: '100 kg × 5', rest: undefined })
  const queue = { [slot]: { done: 0, sets: [{}, { isDrop: true }, {}] } }
  const queued = { ...warm, session: { ...warm.session, nitkaLive: { ...warm.session.nitkaLive, queue } } }
  const top = { ...queued, session: applyControl(queued, 'log', 'top', now + 2000)! }
  expect(workoutCard(top, now + 2000)).toMatchObject({ detail: 'Drop set', progress: 'Drop', set: '80 kg × 5', rest: undefined })
  const drop = { ...top, session: applyControl(top, 'log', 'drop', now + 3000)! }
  expect(workoutCard(drop, now + 3000)).toMatchObject({ detail: 'Set 2/2', progress: '2/2', rest: 93 })
})

test('replacement uses its own per-hand history and the original slot', () => {
  const changed = swap(session, steps(activity, session)[0], 'DB press')
  const next = activeWorkout({ ...record, sessions: [changed, previous] })!
  expect(workoutCard(next, Date.now()).set).toBe('24 kg/hand × 9')
  const logged = applyControl(next, 'log', 'db', Date.now())!
  expect(logged.exercises![0]).toMatchObject({ replaces: 'Bench press', sets: [{ kgPerHand: 24, reps: 9 }] })
})

test('a pending phone change can be applied once, or recovered without overwriting a divergent workout', () => {
  const pending = { revision: 'copy', base: JSON.stringify(workout), projection: { current: JSON.stringify(row) } }
  const saved = reconcile(record, pending)
  if (typeof saved === 'string') throw new Error('Expected the changed record')
  expect(reconcile(saved, pending)).toBe('saved')
  const other = { ...record, sessions: [{ ...session, status: 'completed' as const }] }
  for (const remote of [other, { ...record, sessions: [] }, { ...record, plans: [] },
    { ...record, sessions: [swap(session, steps(activity, session)[0], 'DB press')] }]) {
    expect(reconcile(remote, pending)).toBe('conflict')
    const recovered = keepCopy(remote, pending)
    expect(recovered.sessions.at(-1)).toMatchObject({ id: 'copy', status: 'completed', exercises: [{ sets: [{ kg: 80 }] }] })
    expect(recovered.sessions.slice(0, -1)).toEqual(remote.sessions)
    expect(reconcile(recovered, pending)).toBe('saved')
  }
})

test('run and meditation share pause and resume without inventing readings or completing at zero', () => {
  for (const kind of ['run', 'meditation']) {
    const current = { ...workout, activity: { ...activity, exercises: [], activity: kind, targetMinutes: 5 },
      session: { ...session, activity: kind, notes: 'private' } }
    const card = workoutCard(current, now + 400000)
    expect(card.duration).toBe(kind === 'meditation' ? 300 : undefined)
    expect(card.done).toBe(false)
    expect(JSON.stringify(card)).not.toContain('private')
    expect(applyControl(current, 'pause', 'p', now + 400000)?.durationSeconds).toBe(400)
    expect(applyControl(current, 'log', 'l', now)).toBeUndefined()
  }
})

test('a second meditation rings at the combined target but saves only this sitting, including overtime', () => {
  const meditation = { ...activity, activity: 'meditation', exercises: [], targetMinutes: 20 }
  const live = { ...session, activity: 'meditation' }
  const morning = { ...live, id: 'morning', status: 'completed' as const, durationSeconds: 600 }
  const current = activeWorkout({ ...record, plans: schedule([], meditation), sessions: [
    { ...morning, id: 'yesterday', startedAt: '2026-02-28T07:00:00Z' }, morning, live,
  ] })!
  const card = workoutCard(current, now)
  expect(card.clock + card.duration! * 1000).toBe(now + 600000)
  const paused = applyControl(current, 'pause', 'p', now + 660000)!
  expect(paused.durationSeconds).toBe(660)
  expect(workoutCard({ ...current, session: paused }, now + 720000).clock).toBe(1260000)
})

test('the isolated JSCore entry point loads without React or browser globals', async () => {
  const { runInNewContext } = await import('node:vm')
  const bundle = await Bun.build({ entrypoints: [import.meta.dir + '/../../live-activity/actions.ts'], format: 'iife', minify: true })
  const sandbox: { perform?: (input: string, action: string, id: string, time: number) => string } = {}
  runInNewContext(await bundle.outputs[0].text(), sandbox)
  const response = JSON.parse(sandbox.perform!(JSON.stringify(workout), 'log', 'press', now + 1200))
  expect(JSON.parse(response.current)).toEqual(JSON.parse(JSON.stringify(row)))
  expect(response.card).toMatchObject({ title: 'Row', detail: 'A2 · Set 1/2', undo: true })
})

test('a concurrent edit during a queued write requires review, while a failed save can retry', async () => {
  const pending = { revision: 'copy', base: JSON.stringify(workout), projection: { current: JSON.stringify(row) } }
  let current = record
  const result = await commitPending({
    snapshot: () => current,
    async save(_, __, guard) {
      current = { ...record, sessions: [{ ...session, notes: 'Changed elsewhere' }] }
      if (!guard?.(current)) throw new Error('Workout changed')
    },
  }, pending)
  expect(result).toBe('conflict')
  expect(current.sessions[0].exercises).toBeUndefined()
  await expect(commitPending({
    snapshot: () => record,
    async save() { throw new Error('Storage unavailable') },
  }, pending)).rejects.toThrow('Storage unavailable')
  expect(await commitPending({
    snapshot: () => record,
    async save(next, previous, guard) {
      expect(guard?.(record)).toBe(true)
      expect(previous).toBe(record)
      expect(next.sessions.find(s => s.id === session.id)).toEqual(JSON.parse(JSON.stringify(first)))
    },
  }, pending)).toBe('saved')
})

test('a stale foreground edit cannot erase a newly imported quick set', () => {
  const edited = { ...record, sessions: [{ ...session, notes: 'Foreground edit' }, previous] }
  const guard = workoutGuard(record, edited)!
  expect(guard(record)).toBe(true)
  expect(guard({ ...record, sessions: [first, previous] })).toBe(false)
  expect(guard({ ...record, sessions: [previous] })).toBe(false)
  expect(workoutGuard(record, { ...record, goals: 'Unrelated' })).toBeUndefined()
})

test('the card avoids ambiguous loads, invalid countdowns and invented run metrics', () => {
  const long = { ...workout, history: { [steps(activity, session)[0].slot]: [{ kgPerHand: 12.3456789, reps: 12 }] } }
  expect(workoutCard(long, now).set).toBeUndefined()
  expect(applyControl(long, 'log', 'hidden', now)).toBeUndefined()
  const run = { ...workout, session: { ...session, activity: 'run' }, activity: { ...activity, exercises: [], activity: 'run' } }
  expect(workoutCard(run, now).detail).toBeUndefined()
  expect(workoutCard({ ...run, session: { ...run.session, distanceKm: 3.2 } }, now).detail).toBe('3.20 km last saved')
  const invalid = { ...run, activity: { ...run.activity, activity: 'meditation', targetMinutes: -1 } }
  expect(workoutCard(invalid, now).duration).toBeUndefined()
})
