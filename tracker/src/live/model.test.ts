import { expect, test } from 'bun:test'
import type { Activity, Exercise, LoggedSet, Session } from '../../../shared/types'
import type { QueuedSet } from '../../../shared/workout'
import {
  addDrop, canDrop, changeExercise, clock, editPending, editSet, exerciseGroups, exerciseNote, holdSeconds, isStrength, lastSet, leadIn, linkSuperset, logSet,
  moveExercise, nextStep, noteExercise, numeric, previousSets, removedExercises, removeExercise, reopenSet, seconds, selectStep, setsFor, setToRate,
  startHold, steps, stopHold, swap, toggleTimer, unlinkSuperset, upcomingSets, update, type LiveSession,
} from './model'

const start = Date.parse('2026-01-01T10:00:00Z')
const session: Session = {
  version: 1, id: 's1', startedAt: new Date(start).toISOString(),
  activity: 'strength', status: 'in_progress', plannedActivityId: 'a1',
}
const bench = { name: 'Bench press', sets: 2, reps: 10, restSec: 60 }
const activity: Activity = { id: 'a1', date: '2026-01-01', activity: 'strength', exercises: [bench] }
const circuit = { ...activity, exercises: [bench, ...['Row', 'Press', 'Curl'].map(name => ({ ...bench, name, superset: 'B' }))] }

test('elapsed and rest time survive saves, pauses and reloads without rounding drift', () => {
  const list = steps(activity, session)
  const logged = logSet(session, list, list[0], { id: 'set1', reps: 8 }, start + 3350)
  const paused = toggleTimer(logged, start + 8900)
  const restored = JSON.parse(JSON.stringify(paused)) as Session
  expect(seconds(restored, start + 30000)).toBe(8)
  const resumed = toggleTimer(restored, start + 30000)
  const saved = update(resumed, { notes: 'Good' }, {}, start + 30500)
  expect(saved.durationSeconds).toBe(9)
  expect(saved.nitkaLive?.restStart).toBe(3)
  expect(saved.nitkaLive?.restEnd).toBe(63)
  const completed = update(saved, { status: 'completed' }, {}, start + 31100)
  expect(completed.durationSeconds).toBe(10)
  expect(completed.nitkaLive).toBeUndefined()
  expect(completed.startedAt).toBe(session.startedAt)
})

test('warm-ups stay separate, swaps preserve the plan and all previous sets', () => {
  const list = steps(activity, session)
  const warm = logSet(session, list, list[0], { reps: 5, kg: 20, isWarmup: true })
  expect(steps(activity, warm)[0].done).toBe(0)
  const work = logSet(warm, list, list[0], { reps: 10, kg: 60 })
  const changed = swap(work, list[0], 'DB press')
  expect(changed.exercises?.[0]).toEqual(work.exercises?.[0])
  const after = steps(activity, changed)
  expect(after[0]).toMatchObject({ name: 'DB press', done: 1, sets: 2 })
  const final = logSet(changed, after, after[0], { reps: 9, kgPerHand: 20 })
  expect(nextStep(steps(activity, final))).toBeUndefined()
  expect(steps(activity, final)[0].logged).toMatchObject([
    { exercise: 0, index: 0, set: { isWarmup: true } },
    { exercise: 0, index: 1, set: { kg: 60 } },
    { exercise: 1, index: 0, set: { kgPerHand: 20 } },
  ])
  const complete = update(final, { status: 'completed' })
  expect(complete.exercises).toEqual([
    { name: 'Bench press', sets: [{ reps: 5, kg: 20, isWarmup: true }, { reps: 10, kg: 60 }] },
    { name: 'DB press', replaces: 'Bench press', sets: [{ reps: 9, kgPerHand: 20 }] },
  ])
  expect(previousSets([complete], { name: 'bench PRESS' })).toEqual([{ reps: 10, kg: 60 }])
  expect(activity.exercises?.[0].name).toBe('Bench press')
})

test('supersets alternate, resting at the end of each round', () => {
  const plan = { ...activity, exercises: [{ ...bench, superset: 'A' }, { ...bench, name: 'Row', superset: 'A' }] }
  let current = session
  for (const [i, expected] of ['Bench press', 'Row', 'Bench press', 'Row'].entries()) {
    const list = steps(plan, current)
    const step = nextStep(list)!
    expect(step.name).toBe(expected)
    const result = logSet(current, list, step, { reps: 10 }, start + 1000)
    expect(result.nitkaLive?.restEnd).toBe(i % 2 ? 61 : 1)
    current = result
  }
  expect(nextStep(steps(plan, current))).toBeUndefined()
  expect(steps(plan, current).map(step => step.logged.map(item => item.exercise))).toEqual([[0, 2], [1, 3]])
})

test('a separated superset stays in one list row and finishes before the next exercise', () => {
  const pair = [{ ...bench, superset: 'A', sets: 1 }, { ...bench, name: 'Row', superset: 'A' }]
  const plan = { ...activity, exercises: [pair[0], bench, pair[1], bench] }
  expect(exerciseGroups(plan.exercises)).toEqual([pair, [bench], [bench]])
  let current = session
  for (const index of [0, 2, 2, 1]) {
    const list = steps(plan, current)
    expect(nextStep(list, current)).toBe(list[index])
    current = logSet(current, list, list[index], { reps: 10 })
  }
})

test('superset rest follows the last planned movement of each round in any order', () => {
  const plan = { ...activity, exercises: [
    { ...bench, superset: 'A', sets: 3, restSec: 45 },
    { ...bench, superset: 'A', name: 'Row', restSec: 0 },
    { ...bench, superset: 'A', name: 'Fly', sets: 1, restSec: 90 },
  ] }
  let current: LiveSession = session
  for (const [index, rest] of [[2, 0], [1, 0], [0, 90], [1, 0], [0, 0], [0, 45]]) {
    const list = steps(plan, current)
    const step = list[index]
    current = logSet(selectStep(current, step), list, step, { reps: 8 }, start + 1000)
    expect(current.nitkaLive?.restEnd).toBe(1 + rest)
  }
})

test('long durations, decimal commas and invalid input', () => {
  expect(clock(3605)).toBe('1:00:05')
  expect(numeric('42,5')).toBe(42.5)
  for (const input of ['1.5', '12kg', '', '-1', 'Infinity']) expect(numeric(input, true)).toBeNaN()
})

test('an assistant swap and set advance the active exercise', () => {
  const assistant = { ...session, exercises: [
    { name: 'Bench press', sets: [{ reps: 10 }] },
    { name: 'Dumbbells', replaces: 'Bench press', sets: [] },
  ] }
  expect(steps(activity, assistant)[0]).toMatchObject({ name: 'Dumbbells', done: 1 })
})

test('repeated exercise names stay separate after assistant logging and a retried set', () => {
  const block = { ...bench, sets: 1 }
  const plan = { ...activity, exercises: [block, block] }
  const first = { ...session, exercises: [{ name: bench.name, sets: [{ reps: 10 }] }] }
  const list = steps(plan, first)
  const set = { id: 'set2', reps: 9 }
  const second = logSet(first, list, list[1], set)
  const retry = logSet(second, list, list[1], set)
  expect(steps(plan, retry).map(step => step.done)).toEqual([1, 1])
  expect(retry).toBe(second)
})

test('finishing early drops unused replacements and keeps unknown fields', () => {
  const original = { ...session, weather: 'clear' }
  const changed = swap(original, steps(activity, original)[0], 'DB press')
  const complete = update(changed, { status: 'completed', durationSeconds: 100 })
  expect(complete).toMatchObject({ weather: 'clear', durationSeconds: 100, exercises: [] })
})

test('existing sets open the strength log even without a plan or a familiar activity name', () => {
  const other = { ...activity, activity: 'circuit', exercises: undefined }
  expect(isStrength(other, session)).toBe(false)
  expect(isStrength(other, { ...session, exercises: [{ name: 'Press', sets: [{ reps: 10 }] }] })).toBe(true)
})

function reopen(value: LiveSession): LiveSession {
  return JSON.parse(JSON.stringify(value))
}

test('an out-of-order selection survives reloads, warm-ups and working sets until it is complete', () => {
  const plan = { ...activity, exercises: [bench, { ...bench, name: 'Row' }] }
  let current = reopen(selectStep(session, steps(plan, session)[1]))
  for (const set of [{ reps: 4, isWarmup: true }, { reps: 10 }, { reps: 9 }]) {
    const list = steps(plan, current)
    const step = nextStep(list, current)!
    expect(step.name).toBe('Row')
    current = reopen(logSet(current, list, step, set))
  }
  expect(current.nitkaLive?.selected).toBeUndefined()
  expect(nextStep(steps(plan, current), current)?.name).toBe(bench.name)
})

test('a later superset rotates from the chosen member before returning to earlier work', () => {
  let current = selectStep(session, steps(circuit, session)[2])
  for (const name of ['Press', 'Curl', 'Row', 'Press', 'Curl', 'Row']) {
    const list = steps(circuit, current)
    const step = nextStep(list, current)!
    expect(step.name).toBe(name)
    current = reopen(logSet(current, list, step, { reps: 10 }))
  }
  expect(current.nitkaLive?.selected).toBeUndefined()
  expect(nextStep(steps(circuit, current), current)?.name).toBe(bench.name)
})

test('a newly added duplicate exercise and its swap resume in the right slot during a paused rest', () => {
  const first = steps(activity, session)
  const paused = toggleTimer(logSet(session, first, first[0], { reps: 10 }, start + 3000), start + 8000)
  const added = update(paused, {}, { added: [bench] })
  const second = steps(activity, added)[1]
  const selected = reopen(selectStep(added, second))
  expect(nextStep(steps(activity, selected), selected)).toEqual(second)
  const swapped = reopen(swap(selected, second, 'DB press'))
  expect(nextStep(steps(activity, swapped), swapped)?.name).toBe('DB press')
  expect(swapped.nitkaLive).toMatchObject({ since: null, restEnd: 63 })
  expect(seconds(swapped, start + 90000)).toBe(8)
  expect(update(swapped, { status: 'completed' }).nitkaLive).toBeUndefined()
})

test('a remote completion releases the selection, but an intentional extra set survives reload', () => {
  const plan = { ...activity, exercises: [bench, { ...bench, name: 'Row', sets: 1 }] }
  const selected = selectStep(session, steps(plan, session)[1])
  const remote = { ...selected, exercises: [{ name: 'Row', sets: [{ reps: 10 }] }] }
  const list = steps(plan, remote)
  expect(nextStep(list, remote)).toBe(list[0])
  expect(nextStep(steps(activity, selected), selected)?.name).toBe(bench.name)
  const extra = reopen(selectStep(remote, list[1]))
  expect(nextStep(list, extra)).toBe(list[1])
  const logged = logSet(extra, list, list[1], { reps: 8 })
  expect(nextStep(steps(plan, logged), logged)?.name).toBe(bench.name)
  expect(nextStep(steps(plan, logged), extra)?.name).toBe(bench.name)
})

test('completion transfers a pending MCP swap to the first logged set in its own slot', () => {
  const plan = { ...activity, exercises: [bench, bench] }
  const slot = steps(plan, session)[1].slot
  const pending = { name: 'Row', sets: [], replaces: bench.name, nitkaSlot: slot, nitkaSwapId: 'swap1' }
  const changed = { ...session, exercises: [pending] }
  const list = steps(plan, changed)
  const other = logSet(changed, list, list[0], { reps: 8 })
  const row = logSet(other, list, list[1], { reps: 9 })
  const again = logSet(row, list, list[0], { reps: 10 })
  const final = logSet(again, list, list[1], { reps: 11 })
  expect(update(final, { status: 'completed' }).exercises).toEqual([
    { name: bench.name, sets: [{ reps: 8 }] },
    { name: 'Row', sets: [{ reps: 9 }], replaces: bench.name, nitkaSwapId: 'swap1' },
    { name: bench.name, sets: [{ reps: 10 }] },
    { name: 'Row', sets: [{ reps: 11 }] },
  ])
})

test('unused swaps collapse to the original exercise and reverting cancels the substitution', () => {
  const first = swap(session, steps(activity, session)[0], 'DB press')
  for (const name of ['Push-up', bench.name]) {
    const changed = swap(first, steps(activity, first)[0], name)
    const list = steps(activity, changed)
    const logged = logSet(changed, list, list[0], { reps: 8 })
    expect(update(logged, { status: 'completed' }).exercises).toEqual([
      { name, sets: [{ reps: 8 }], ...(name === bench.name ? {} : { replaces: bench.name }) },
    ])
    expect(logged.exercises?.at(-1)?.replaces).toBe('DB press')
  }
})

test('supersets rotate after an assistant logs a set or a warm-up becomes a working set', () => {
  const list = steps(circuit, session)
  const chosen = selectStep(session, list[2])
  const remote = reopen({ ...chosen, exercises: [{ name: 'Press', sets: [{ reps: 10 }] }] })
  const after = steps(circuit, remote)
  expect(nextStep(after, remote)?.name).toBe('Curl')
  const continued = reopen(logSet(remote, after, after[3], { reps: 10 }))
  expect(nextStep(steps(circuit, continued), continued)?.name).toBe('Row')

  const edited = reopen(logSet(chosen, list, list[2], { reps: 8, isWarmup: true }))
  expect(nextStep(steps(circuit, edited), edited)?.name).toBe('Press')
  const promoted = editSet(circuit, edited, { exercise: 0, index: 0 }, { reps: 8 })
  expect(nextStep(steps(circuit, promoted), promoted)?.name).toBe('Curl')
})

test('synced rounds rotate from the last working set in the selected superset', () => {
  const chosen = selectStep(session, steps(circuit, session)[2])
  const exercises = ['Press', 'Curl', 'Row'].map(name => ({ name, sets: [{ reps: 10 }] }))
  const remote = reopen({ ...chosen, exercises: [
    ...exercises, { name: 'Press', sets: [{ reps: 5, isWarmup: true }] }, { name: bench.name, sets: [{ reps: 10 }] },
  ] })
  expect(nextStep(steps(circuit, remote), remote)?.name).toBe('Press')

  const partial = reopen({ ...chosen, exercises: exercises.slice(0, 2) })
  expect(nextStep(steps(circuit, partial), partial)?.name).toBe('Row')
})

test('a synced or promoted extra set continues the superset', () => {
  const done = { ...session, exercises: [{ name: 'Press', sets: [{ reps: 10 }, { reps: 10 }] }] }
  const extra = selectStep(done, steps(circuit, done)[2])
  const remote = reopen({ ...extra, exercises: [...done.exercises, { name: 'Press', sets: [{ reps: 8 }] }] })
  expect(nextStep(steps(circuit, remote), remote)?.name).toBe('Curl')

  const list = steps(circuit, extra)
  const warmup = logSet(extra, list, list[2], { reps: 8, isWarmup: true })
  const promoted = editSet(circuit, warmup, { exercise: 0, index: 2 }, { reps: 8 })
  expect(nextStep(steps(circuit, promoted), promoted)?.name).toBe('Curl')
})

test('removing a selected working set lets an assistant log it again and advance', () => {
  const work = { ...session, exercises: [{ name: 'Press', sets: [{ reps: 10 }] }] }
  const chosen = selectStep(work, steps(circuit, work)[2])
  const removed = reopen(editSet(circuit, chosen, { exercise: 0, index: 0 }))
  expect(nextStep(steps(circuit, removed), removed)?.name).toBe('Press')
  const remote = { ...removed, exercises: work.exercises }
  expect(nextStep(steps(circuit, remote), remote)?.name).toBe('Curl')
})

test('demoting and promoting a set refreshes an extra selection', () => {
  const work = { ...session, exercises: [{ name: 'Press', sets: [{ reps: 10 }, { reps: 9 }] }] }
  const extra = selectStep(work, steps(circuit, work)[2])
  const item = { exercise: 0, index: 1 }
  const demoted = reopen(editSet(circuit, extra, item, { reps: 9, isWarmup: true }))
  expect(nextStep(steps(circuit, demoted), demoted)?.name).toBe('Press')
  const promoted = editSet(circuit, demoted, item, { reps: 9 })
  expect(nextStep(steps(circuit, promoted), promoted)?.name).toBe('Curl')
})

test('correcting a finished set preserves session time, identity and unrelated data', () => {
  const logged = { id: 'set-1', kg: 55, reps: 10, rir: 2, tempo: 'slow' }
  const other = { kg: 60, reps: 8 }
  const completed: Session = { ...session, status: 'completed', durationSeconds: 240,
    exercises: [{ name: bench.name, sets: [logged, other] }] }
  const corrected = editSet(activity, completed, { exercise: 0, index: 0 }, { kgPerHand: 25, reps: 9 })
  const updated = { id: 'set-1', kgPerHand: 25, reps: 9, tempo: 'slow' }
  expect(corrected).toEqual({ ...completed, exercises: [{ name: bench.name, sets: [updated, other] }] })
  expect(completed.exercises?.[0].sets[0]).toBe(logged)
})

test('logging, swapping and correcting keep each movement ID with its own sets', () => {
  const plan = { ...activity, exercises: [{ ...bench, exerciseId: 'bench' }, { ...bench, exerciseId: 'other' }] }
  const list = steps(plan, session)
  const first = logSet(session, list, list[0], { reps: 10 })
  const swapped = swap(first, list[0], 'DB press', 'db')
  const after = steps(plan, swapped)
  expect(after.map(step => [step.exerciseId, step.done])).toEqual([['db', 1], ['other', 0]])
  const logged = logSet(swapped, after, after[0], { reps: 9 })
  const custom = swap(logged, after[1], 'Own variation')
  const next = steps(plan, custom)
  expect(next[1].exerciseId).toBeUndefined()
  const finished = update(logSet(custom, next, next[1], { reps: 8 }), { status: 'completed' })
  const edited = editSet(plan, finished, { exercise: 1, index: 0 }, { reps: 7 })
  expect(edited.exercises).toEqual([
    { name: bench.name, exerciseId: 'bench', sets: [{ reps: 10 }] },
    { name: 'DB press', exerciseId: 'db', replaces: bench.name, sets: [{ reps: 7 }] },
    { name: 'Own variation', replaces: bench.name, sets: [{ reps: 8 }] },
  ])
})

test('a spontaneous set of the original lift leaves the swapped movement alone', () => {
  const changed = swap(session, steps(activity, session)[0], 'DB press', 'dumbbell-bench-press')
  const extra = { name: bench.name, exerciseId: 'barbell-bench-press', sets: [{ reps: 6 }] }
  const [step] = steps(activity, { ...changed, exercises: [...changed.exercises!, extra] })
  expect(step).toMatchObject({ name: 'DB press', exerciseId: 'dumbbell-bench-press', done: 0 })
})

const squat = { name: 'Squat', sets: 3, reps: 5 }
const plank = { name: 'Plank', sets: 2, reps: 1, durationSeconds: 45, restSec: 30 }
const hold = { reps: 1, durationSeconds: 45 }
const workout = (...exercises: Exercise[]): Activity => ({ ...activity, exercises })

function queued(plan: Activity, sets: QueuedSet[], index = 0, from: LiveSession = session) {
  return reopen(editPending(from, steps(plan, from)[index], sets))
}
function upcoming(plan: Activity, current: LiveSession, previous: LoggedSet[] = [], index = 0) {
  const step = steps(plan, current)[index]
  return upcomingSets(step, previous, setsFor(current, step))
}
function log(plan: Activity, current: LiveSession, row = 0, now = start, changes: Partial<LoggedSet> = {}) {
  const list = steps(plan, current)
  const step = nextStep(list, current)!
  return reopen(logSet(current, list, step, { ...upcoming(plan, current, [], list.indexOf(step))[row], ...changes }, now, row))
}
const loads = (sets: LoggedSet[]) => sets.map(set => set.kgPerHand ?? set.kg)
const pendingOf = (plan: Activity, current: LiveSession, index = 0) => steps(plan, current)[index].pending
const names = (list: { name: string }[]) => list.map(item => item.name)
const labels = (plan: Activity, current: LiveSession) => steps(plan, current).map(step => step.superset || undefined)
const rested = (current: LiveSession) => current.nitkaLive!.restEnd! - current.nitkaLive!.restStart!

test('warm-ups ramp to loadable weights and reflow with their count and the working load', () => {
  const ramps = [[1, [[50, 8]]], [2, [[50, 8], [75, 4]]], [3, [[40, 10], [60, 6], [80, 3]]], [4, [[40, 10], [60, 6], [80, 3], [80, 3]]]] as const
  for (const [warmupSets, expected] of ramps) {
    const sets = upcoming(workout({ ...squat, kg: 100, warmupSets }), session)
    expect(sets.filter(set => set.isWarmup).map(set => [set.kg!, set.reps])).toEqual(expected.map(pair => [...pair]))
  }
  expect(loads(upcoming(workout({ ...squat, kg: 47.5, warmupSets: 3 }), session)).slice(0, 3)).toEqual([20, 27.5, 37.5])
  expect(loads(upcoming(workout({ ...squat, kgPerHand: 17, warmupSets: 2 }), session)).slice(0, 2)).toEqual([9, 13])

  const plan = workout({ ...squat, kg: 100, warmupSets: 2 })
  const warm = log(plan, session)
  expect(rested(warm)).toBe(0)
  const more = queued(plan, [{ isWarmup: true }, { isWarmup: true, kg: 70, reps: 2 }, { kg: 120 }], 0, warm)
  expect(upcoming(plan, more)).toMatchObject([{ kg: 72.5, reps: 6 }, { kg: 70, reps: 2 }, { kg: 120 }])
})

test('timed exercises use timed warm-ups and never inherit reps chosen before the change', () => {
  const carry = workout({ ...plank, kgPerHand: 20, warmupSets: 1 })
  expect(upcoming(carry, session)[0]).toEqual({ reps: 1, durationSeconds: 45, kgPerHand: 10, isWarmup: true })
  const chosen = queued(workout(squat), [{ reps: 8, kg: 40 }, {}])
  const slots = [steps(workout(squat), chosen)[0].slot]
  const timed = reopen(changeExercise(chosen, slots, { durationSeconds: 30 }))
  expect(upcoming(workout(squat), timed)).toMatchObject([{ reps: 1, durationSeconds: 30, kg: 40 }, { reps: 1, durationSeconds: 30 }])
  const back = reopen(changeExercise(queued(workout(squat), [{ durationSeconds: 50 }], 0, timed), slots, { durationSeconds: 0 }))
  expect(upcoming(workout(squat), back)).toEqual([{ reps: 5 }])
  const plan = workout(plank)
  const reps = reopen(changeExercise(session, [steps(plan, session)[0].slot], { durationSeconds: 0 }))
  expect(upcoming(plan, reps)[0].durationSeconds).toBeUndefined()
})

test('less weight keeps the reps you managed last time, more weight starts at the planned reps', () => {
  const plan = workout({ ...squat, reps: [6, 8] })
  const reps = (set: QueuedSet, previous: LoggedSet) => upcoming(plan, queued(plan, [set]), [previous])[0].reps
  expect(reps({ kg: 60 }, { kg: 62.5, reps: 8 })).toBe(8)
  expect(reps({ kg: 60 }, { kg: 62.5, reps: 4 })).toBe(6)
  expect(reps({ kg: 62.5 }, { kg: 62.5, reps: 4 })).toBe(4)
  expect(reps({ kg: 65 }, { kg: 62.5, reps: 8 })).toBe(6)
  expect(reps({ kgPerHand: 30 }, { kg: 62.5, reps: 8 })).toBe(6)
})

test('a load changed today carries on until the next explicit choice', () => {
  const plan = workout({ ...squat, sets: 5 })
  const previous = [60, 70, 80, 80, 80].map(kg => ({ kg, reps: 6 }))
  expect(loads(upcoming(plan, session, previous))).toEqual([60, 70, 80, 80, 80])
  expect(loads(upcoming(plan, queued(plan, [{}, { kg: 75 }, {}, { kg: 50 }, {}]), previous))).toEqual([60, 75, 75, 50, 50])
  const logged = log(plan, queued(plan, [{}, {}, { kg: 90 }, {}]), 0, start, { kg: 65 })
  expect(loads(upcoming(plan, logged, previous))).toEqual([65, 90, 90])
})

test('a planned load beats history, then the load used in the same slot takes over', () => {
  const plan = workout({ ...squat, kg: 80 })
  for (const previous of [[70, 72.5, 75], [80, 85, 90]].map(list => list.map(kg => ({ kg, reps: 7 })))) {
    expect(loads(upcoming(plan, session, previous))).toEqual([80, 80, 80])
    expect(loads(upcoming(plan, log(plan, session), previous))).toEqual([80, 80])
    expect(loads(upcoming(plan, log(plan, session, 0, start, { kg: 82.5 }), previous))).toEqual([82.5, 82.5])
  }
  const backoff = workout({ ...squat, sets: 1, kg: 100 }, { ...squat, kg: 80 })
  expect(loads(upcoming(backoff, log(backoff, session), [], 1))).toEqual([80, 80, 80])
})

test('a cleared load survives saving, stays clear for later sets and never reaches the record', () => {
  const plan = workout({ ...squat, kg: 80 })
  const cleared = queued(plan, [{ kg: null, kgPerHand: undefined }, {}, { isDrop: true }])
  expect(loads(upcoming(plan, cleared, [{ kg: 70, reps: 5 }]))).toEqual([undefined, undefined, undefined])
  expect('kg' in log(plan, cleared).exercises![0].sets[0]).toBe(false)
  const edited = editSet(plan, log(plan, session), { exercise: 0, index: 0 }, { reps: 5, kg: null } as unknown as LoggedSet)
  expect(reopen(edited).exercises![0].sets).toEqual([{ reps: 5 }])
})

test('a swap leaves the loads of the old movement behind, and swapping back restores the plan', () => {
  const plan = workout({ ...squat, kg: 80, superset: 'A', restSec: 60 })
  const { slot } = steps(plan, session)[0]
  const changed = changeExercise(queued(plan, [{ kg: 85 }, {}]), [slot], { restSec: 120, superset: '' })
  const swapped = reopen(swap(changed, steps(plan, changed)[0], 'Leg press'))
  expect(steps(plan, swapped)[0]).toMatchObject({ name: 'Leg press', planned: 'Squat', restSec: 120, superset: '' })
  expect(upcoming(plan, swapped, [{ kg: 150, reps: 9 }])).toMatchObject([{ kg: 150, reps: 9 }, { kg: 150, reps: 9 }])
  expect(loads(upcoming(plan, swapped))).toEqual([undefined, undefined])
  const back = swap(swapped, steps(plan, swapped)[0], 'Squat')
  expect(loads(upcoming(plan, back))).toEqual([80, 80])
})

test('a hold logs the set it started with, including edits to its row, while other rows come and go', () => {
  const plan = workout({ ...squat, name: 'Carry', durationSeconds: 45, kg: 40 })
  const held = startHold(session, steps(plan, session)[0], upcoming(plan, session)[0], start)
  const edit = (current: LiveSession, change: (sets: QueuedSet[]) => QueuedSet[]) => {
    const [step] = steps(plan, current)
    return reopen(editPending(current, step, change(step.pending)))
  }
  const set = (current: LiveSession) => current.nitkaLive!.hold!.set
  const perHand = (sets: QueuedSet[]) => sets.map((row, i) => i === sets.length - 3 ? { ...row, kgPerHand: 20, kg: undefined } : row)
  const added = edit(edit(held, perHand), sets => [...sets, {}])
  const warmed = edit(edit(added, sets => [{ isWarmup: true }, ...sets]), sets => [{ ...sets[0], kg: 10 }, ...sets.slice(1)])
  const assisted = { ...added, exercises: [{ name: 'Carry', sets: [{ reps: 1, durationSeconds: 45, kg: 40 }] }] }
  const later = edit(edit(assisted, sets => [...sets, {}]), sets => [{ ...sets[0], kg: 25, durationSeconds: 30 }, ...sets.slice(1)])
  const removed = edit(added, sets => sets.slice(1))
  for (const current of [added, warmed, assisted, later, removed]) expect(set(current)).toEqual({ reps: 1, durationSeconds: 45, kgPerHand: 20 })
  expect(set(edit(held, ([row, ...rest]) => [{ ...row, kg: null, durationSeconds: 60 }, ...rest]))).toEqual({ reps: 1, durationSeconds: 60 })
})

test('stopping a hold goes back to its exercise, and counting reps instead ends the hold', () => {
  const plan = workout(squat, plank)
  const held = startHold(session, steps(plan, session)[1], hold, start)
  const looking = selectStep(held, steps(plan, held)[0])
  const list = steps(plan, looking)
  const stopped = reopen(stopHold(looking, list, list[1], { reps: 1 }, start + (leadIn + 20) * 1000))
  expect(nextStep(steps(plan, stopped), stopped)?.name).toBe('Plank')
  expect(changeExercise(held, [list[1].slot], { durationSeconds: 0 }).nitkaLive!.hold).toBeUndefined()
  expect(changeExercise(held, [list[1].slot], { restSec: 60 }).nitkaLive!.hold).toBeDefined()
})

test('a drop continues a set of its own movement, so a swap starts without one', () => {
  const plan = workout({ ...squat, kg: 80 })
  const logged = log(plan, session, 0, start, { id: 'a' })
  expect(canDrop(steps(plan, logged)[0])).toBe(true)
  const swapped = reopen(swap(logged, steps(plan, logged)[0], 'Leg press'))
  expect(canDrop(steps(plan, swapped)[0])).toBe(false)
  expect(loads(upcoming(plan, queued(plan, [{ isDrop: true }, {}], 0, swapped)))).toEqual([undefined, undefined])
})

test('a working set logged by the assistant leads into its drop, not the superset partner', () => {
  const plan = workout({ ...squat, superset: 'A' }, { ...bench, superset: 'A' })
  const { slot } = steps(plan, session)[0]
  const exercises = [{ name: 'Squat', superset: 'A', sets: [{ reps: 5, kg: 80 }] }]
  const queue = { [slot]: { done: 1, sets: [{ isDrop: true }, {}, {}] } }
  for (const selected of [undefined, { slot, done: 0 }]) {
    const current = { ...session, exercises, nitkaLive: { queue, selected } }
    expect(nextStep(steps(plan, current), current)?.name).toBe('Squat')
  }
})

test('sets from before a superset keep no label when the same exercise goes again', () => {
  const plan = workout(squat, bench)
  const first = log(plan, session)
  const linked = linkSuperset(first, steps(plan, first), steps(plan, first))
  expect(log(plan, linked).exercises!.map(result => result.superset)).toEqual([undefined, 'A'])
})

test('undoing a set from before the superset restarts its rounds', () => {
  const plan = workout(squat, bench)
  const first = log(plan, session, 0, start, { id: 'a' })
  const linked = linkSuperset(first, steps(plan, first), steps(plan, first))
  const undone = reopen(reopenSet(plan, linked, lastSet(linked)!))
  expect(steps(plan, undone)[0]).toMatchObject({ done: 0, joinedAt: 0 })
  const again = log(plan, undone, 0, start, { id: 'b' })
  expect(rested(again)).toBe(0)
  expect(nextStep(steps(plan, again), again)?.name).toBe('Bench press')
})

test('a set reopened after changing to time keeps its load but not its reps', () => {
  const plan = workout(squat)
  const logged = log(plan, session, 0, start, { id: 'a', reps: 8, kg: 40 })
  const timed = reopen(changeExercise(logged, [steps(plan, logged)[0].slot], { durationSeconds: 30 }))
  expect(upcoming(plan, reopenSet(plan, timed, lastSet(timed)!))[0]).toEqual({ reps: 1, durationSeconds: 30, kg: 40 })
})

test('effort asks about every set of a superset round, oldest first', () => {
  const plan = workout({ ...squat, superset: 'A' }, { ...bench, superset: 'A' })
  const rate = (current: LiveSession) => {
    const entry = setToRate(steps(plan, current), current)!
    return [current.exercises![entry.exercise].name, editSet(plan, current, entry, { ...entry.set, rir: 1 }, start)] as const
  }
  const round = log(plan, log(plan, session, 0, start, { id: 'a' }), 0, start, { id: 'b' })
  const [first, once] = rate(round)
  const [second, twice] = rate(once)
  expect([first, second, rate(twice)[0]]).toEqual(['Squat', 'Bench press', 'Bench press'])
  expect(rate(log(plan, round, 0, start, { id: 'c' }))[0]).toBe('Squat')
})

test('removing an extra set does not ask for it again, removing a planned one does', () => {
  const plan = workout({ ...squat, sets: 1 })
  const extra = log(plan, log(plan, queued(plan, [{}, {}]), 0, start, { id: 'a' }), 0, start, { id: 'b' })
  const removed = reopen(editSet(plan, extra, { exercise: 0, index: 1 }))
  expect(pendingOf(plan, removed)).toEqual([])
  expect(pendingOf(plan, reopen(editSet(plan, removed, { exercise: 0, index: 0 })))).toEqual([{}])
})

test('a swap drops only the hold it belongs to, and forgets how the old movement counted its load', () => {
  const plan = workout(plank, squat)
  const list = steps(plan, session)
  const held = changeExercise(startHold(session, list[0], hold, start), [list[1].slot], { perHand: true })
  const other = reopen(swap(held, steps(plan, held)[1], 'Leg press'))
  expect(other.nitkaLive!.hold).toEqual(held.nitkaLive!.hold)
  expect(steps(plan, other)[1].perHand).toBeUndefined()
  expect(swap(held, steps(plan, held)[0], 'Side plank').nitkaLive!.hold).toBeUndefined()
})

test('undo brings back the warm-ups that set skipped, and leaves old loads behind after a swap', () => {
  const plan = workout({ ...squat, kg: 80, warmupSets: 2 })
  const logged = log(plan, session, 2, start, { id: 'a' })
  expect(pendingOf(plan, logged)).toEqual([{}, {}])
  const undone = reopen(reopenSet(plan, logged, lastSet(logged)!))
  expect(pendingOf(plan, undone).map(set => !!set.isWarmup)).toEqual([true, true, false, false, false])
  const later = log(plan, logged, 0, start, { id: 'b' })
  expect(pendingOf(plan, reopen(reopenSet(plan, later, lastSet(later)!))).map(set => !!set.isWarmup)).toEqual([false, false])
  const swapped = swap(logged, steps(plan, logged)[0], 'Leg press')
  expect(loads(upcoming(plan, reopen(reopenSet(plan, swapped, lastSet(swapped)!))))).toEqual(Array(5).fill(undefined))
})

test('drop sets get lighter without rest or using up planned sets, then the full rest starts', () => {
  const plan = workout({ ...squat, sets: 2, kg: 80, restSec: 60 }, bench)
  let current = queued(plan, [{}, { isDrop: true }, { isDrop: true }, {}, { isDrop: true }])
  expect(loads(upcoming(plan, current))).toEqual([80, 65, 52.5, 80, 65])
  for (const [done, rest] of [[1, 0], [1, 0], [1, 60], [2, 0], [2, 60]]) {
    expect(nextStep(steps(plan, current), current)?.name).toBe('Squat')
    current = log(plan, current)
    expect([steps(plan, current)[0].done, rested(current)]).toEqual([done, rest])
  }
  expect(loads(steps(plan, current)[0].logged.map(item => item.set))).toEqual([80, 65, 52.5, 80, 65])
  expect(nextStep(steps(plan, current), current)?.name).toBe(bench.name)
})

test('a superset waits for the drop set, and rests after the round also when it ends on a drop', () => {
  const plan = workout({ ...bench, superset: 'A' }, { ...bench, name: 'Row', superset: 'A', restSec: 75 })
  let current = queued(plan, [{}, { isDrop: true }, {}])
  current = queued(plan, [{}, {}, { isDrop: true }], 1, current)
  const order: [string, number][] = []
  for (let step = nextStep(steps(plan, current)); step; step = nextStep(steps(plan, current), current)) {
    current = log(plan, current)
    order.push([step.name, rested(current)])
  }
  expect(order).toEqual([['Bench press', 0], ['Bench press', 0], ['Row', 75], ['Bench press', 0], ['Row', 0], ['Row', 75]])
})

test('logging a later row first keeps the other rows, and brings its drop set along', () => {
  const plan = workout(squat)
  const rows = [{ isWarmup: true }, { kg: 60 }, { kg: 70 }, { isDrop: true }, { kg: 50 }]
  const middle = log(plan, queued(plan, rows), 2)
  expect(middle.exercises![0].sets).toEqual([{ kg: 70, reps: 5 }])
  expect(pendingOf(plan, middle)).toEqual([{ isDrop: true }, { kg: 60 }, { kg: 50 }])
  expect(rested(middle)).toBe(0)
  expect(loads(upcoming(plan, middle))).toEqual([55, 60, 50])
  const last = log(plan, queued(plan, rows), 4)
  expect(pendingOf(plan, last)).toEqual([{ kg: 60 }, { kg: 70 }, { isDrop: true }])
  const warm = log(plan, queued(plan, [{ isWarmup: true, kg: 20 }, { isWarmup: true, kg: 40 }, {}]), 1)
  expect(pendingOf(plan, warm)).toEqual([{ isWarmup: true, kg: 20 }, {}])
})

test('reopening any set puts it next with its own values', () => {
  const plan = workout({ ...squat, kg: 80, warmupSets: 1 }, bench)
  let current = queued(plan, [{ isWarmup: true }, { kg: 80 }, { isDrop: true }, { kg: 90, reps: 3 }, { kg: 85 }])
  for (let i = 0; i < 4; i++) current = log(plan, current)
  const { logged } = steps(plan, current)[0]
  const expected = [{ kg: 40, reps: 8, isWarmup: true }, { kg: 80, reps: 5 }, { kg: 65, reps: 5, isDrop: true }, { kg: 90, reps: 3 }]
  for (const [i, item] of logged.entries()) {
    const reopened = reopen(reopenSet(plan, selectStep(current, steps(plan, current)[1]), item))
    expect(upcoming(plan, reopened)).toEqual([expected[i], { kg: 85, reps: 5 }])
    expect(nextStep(steps(plan, reopened), reopened)?.name).toBe('Squat')
    const again = log(plan, reopened)
    expect(steps(plan, again)[0]).toMatchObject({ done: 2, sets: 3, pending: [{ kg: 85 }] })
  }
  const bodyweight = log(workout(squat), session)
  const undone = reopen(reopenSet(workout(squat), bodyweight, lastSet(bodyweight)!))
  expect(upcoming(workout(squat), undone, [{ kg: 70, reps: 5 }])[0]).toEqual({ reps: 5 })
  expect(undone.nitkaLive?.restEnd).toBe(0)
  const held = log(workout(plank), session, 0, start, { durationSeconds: 52 })
  expect(upcoming(workout(plank), reopenSet(workout(plank), held, lastSet(held)!))[0]).toEqual({ reps: 1, durationSeconds: 52 })
})

test('the upcoming sets follow sets logged or removed elsewhere, and plan changes until you edit them', () => {
  const plan = workout({ ...squat, warmupSets: 2 })
  const sets: LoggedSet[] = [{ reps: 5, isWarmup: true }]
  const remote = (from: LiveSession, logged: LoggedSet[]) => ({ ...from, exercises: [{ name: 'Squat', sets: logged }] })
  expect(pendingOf(plan, remote(session, sets))).toHaveLength(4)
  const local = log(plan, session, 2)
  expect(pendingOf(workout({ ...squat, sets: 5 }), local)).toHaveLength(4)

  const edited = queued(plan, [{ isWarmup: true }, { kg: 60 }, { isDrop: true }, { kg: 70 }, { kg: 80 }])
  expect(pendingOf(plan, remote(edited, [{ reps: 5 }]))).toEqual([{ isDrop: true }, { kg: 70 }, { kg: 80 }])
  expect(pendingOf(plan, remote(edited, [{ reps: 5 }, { reps: 5 }]))).toEqual([{ kg: 80 }])
  expect(steps(plan, remote(edited, Array(5).fill({ reps: 5 })))[0]).toMatchObject({ pending: [], done: 5, sets: 5 })
  const logged = log(plan, edited, 1)
  expect(pendingOf(plan, { ...logged, exercises: [] })).toEqual([{}, { isDrop: true }, { kg: 70 }, { kg: 80 }])
})

test('added, duplicated, moved, removed and restored exercises keep their own slots', () => {
  const plan = workout(squat, bench, { ...bench, name: 'Row', superset: 'A' }, { ...bench, name: 'Fly', superset: 'A' })
  const added = reopen(update(session, {}, { added: [squat] }))
  const list = steps(plan, added)
  expect(list.map(step => step.slot)).toEqual([['squat', 0], ['bench press', 0], ['row', 0], ['fly', 0], ['squat', 1]].map(slot => JSON.stringify(slot)))
  const up = reopen(moveExercise(added, list, list[3], -1))
  expect(names(steps(plan, up))).toEqual(['Squat', 'Row', 'Fly', 'Bench press', 'Squat'])
  const first = reopen(moveExercise(up, steps(plan, up), steps(plan, up)[4], -1))
  expect(names(steps(plan, first))).toEqual(['Squat', 'Row', 'Fly', 'Squat', 'Bench press'])

  const swapped = workout(squat, squat)
  const reordered = moveExercise(session, steps(swapped, session), steps(swapped, session)[1], -1)
  const remote = { ...reordered, exercises: [{ name: 'Squat', sets: [{ reps: 5 }] }] }
  const second = steps(swapped, remote)[0]
  expect(steps(swapped, logSet(remote, steps(swapped, remote), second, { reps: 4 })).map(step => [step.slot, step.done]))
    .toEqual([[second.slot, 1], [steps(swapped, remote)[1].slot, 1]])

  const removed = reopen(removeExercise(added, list, list[0]))
  expect(names(steps(plan, removed))).toEqual(['Bench press', 'Row', 'Fly', 'Squat'])
  expect(names(removedExercises(plan, removed))).toEqual(['Squat'])
  const restored = reopen(changeExercise(removed, [list[0].slot], { removed: false }))
  expect(steps(plan, restored)[0].slot).toBe(list[0].slot)
  const elsewhere = { ...removed, exercises: [{ name: 'Squat', sets: [{ reps: 5 }] }] }
  expect(steps(plan, elsewhere)[0]).toMatchObject({ name: 'Squat', done: 1 })
  expect(removedExercises(plan, elsewhere)).toEqual([])

  const skipped = reopen(removeExercise(log(plan, session), steps(plan, log(plan, session)), steps(plan, log(plan, session))[0]))
  expect(steps(plan, skipped)[0]).toMatchObject({ done: 1, sets: 1, pending: [] })
  expect(nextStep(steps(plan, skipped), skipped)?.name).toBe(bench.name)
})

test('linking joins whole supersets, and no member is ever left in one alone', () => {
  const plan = workout(...['A', 'A', 'B', 'B', ''].map((superset, i) => ({ ...bench, name: 'E' + i, superset })))
  const list = steps(plan, session)
  const merged = reopen(linkSuperset(session, list, [list[1], list[2]]))
  expect(labels(plan, merged)).toEqual(['A', 'A', 'A', 'A', undefined])
  expect(exerciseGroups(steps(plan, merged))).toHaveLength(2)
  const joined = reopen(linkSuperset(session, list, [list[4], list[3]]))
  expect(labels(plan, joined)).toEqual(['A', 'A', 'B', 'B', 'B'])
  const three = steps(plan, joined)
  expect(labels(plan, reopen(unlinkSuperset(joined, three, three[2])))).toEqual(['A', 'A', undefined, 'B', 'B'])
  const pair = reopen(unlinkSuperset(session, list, list[0]))
  expect(labels(plan, pair)).toEqual([undefined, undefined, 'B', 'B', undefined])

  const solo = steps(plan, pair)
  expect(labels(plan, linkSuperset(pair, solo, [solo[0], solo[4]]))).toEqual(['A', undefined, 'B', 'B', 'A'])
  const used = { ...pair, exercises: [{ name: 'E0', superset: 'A', sets: [{ reps: 5 }] }] }
  expect(labels(plan, linkSuperset(used, solo, [solo[0], solo[4]]))[0]).toBe('C')

  const removed = reopen(removeExercise(log(plan, session), steps(plan, log(plan, session)), steps(plan, log(plan, session))[0]))
  expect(labels(plan, removed).slice(0, 2)).toEqual([undefined, undefined])
  expect(nextStep(steps(plan, removed), removed)?.name).toBe('E1')
})

test('results keep the superset label after a swap or a note made before the first set', () => {
  const plan = workout({ ...bench, superset: 'A' }, { ...bench, name: 'Row', superset: 'A' })
  const swapped = swap(session, steps(plan, session)[0], 'DB press')
  expect(log(plan, swapped).exercises![0]).toMatchObject({ name: 'DB press', superset: 'A' })
  const noted = log(plan, noteExercise(session, steps(plan, session)[0], 'Seat 4'))
  expect(noted.exercises).toMatchObject([{ superset: 'A', notes: 'Seat 4', sets: [{}] }])

  const round = log(plan, log(plan, noted))
  expect(round.exercises).toHaveLength(3)
  expect(exerciseNote(round, steps(plan, round)[0])).toBe('Seat 4')
  const cleared = reopen(noteExercise(round, steps(plan, round)[0], ' '))
  expect(cleared.exercises!.some(result => result.notes)).toBe(false)
  const replaced = swap(round, steps(plan, round)[0], 'DB press')
  expect(exerciseNote(replaced, steps(plan, replaced)[0])).toBeUndefined()
})

test('a hold counts from the lead-in, freezes while paused and logs the held time', () => {
  const plan = workout(plank, bench)
  const list = steps(plan, session)
  const at = (offset: number) => start + offset * 1000
  const set = upcoming(plan, session)[0]
  const holding = reopen(startHold(session, list[0], hold, at(2)))
  expect(holdSeconds(session, at(2))).toBeUndefined()
  expect([2, 2 + leadIn, 12 + leadIn].map(offset => holdSeconds(holding, at(offset)))).toEqual([-leadIn, 0, 10])
  for (const offset of [3, 2 + leadIn]) {
    const early = reopen(stopHold(holding, list, list[0], set, at(offset)))
    expect(early.exercises).toBeUndefined()
    expect(early.nitkaLive?.hold).toBeUndefined()
  }
  const paused = reopen(toggleTimer(holding, at(20)))
  expect(holdSeconds(paused, at(500))).toBe(18 - leadIn)
  const stopped = reopen(stopHold(toggleTimer(paused, at(500)), list, list[0], set, at(510)))
  expect(stopped.exercises![0].sets).toEqual([{ reps: 1, durationSeconds: 28 - leadIn }])
  expect(rested(stopped)).toBe(30)
  expect(holdSeconds(selectStep(holding, list[1]), at(20))).toBe(18 - leadIn)
  for (const moved of [removeExercise(holding, list, list[0]), swap(holding, list[0], 'Side plank')]) {
    expect(holdSeconds(moved, at(20))).toBeUndefined()
  }
  expect(holdSeconds(removeExercise(holding, list, list[1]), at(20))).toBe(18 - leadIn)
})

test('the last set still starts its rest, and nothing is left to do', () => {
  const plan = workout({ ...bench, sets: 1 })
  const done = log(plan, session)
  expect(rested(done)).toBe(60)
  expect(nextStep(steps(plan, done), done)).toBeUndefined()
})

test('finishing drops empty results but keeps notes', () => {
  const plan = workout(squat, bench)
  const noted = noteExercise(log(plan, session), steps(plan, session)[1], 'Skipped, sore shoulder')
  const undone = editSet(plan, noted, { exercise: 0, index: 0 })
  const remote = { ...undone, exercises: [...undone.exercises!, { name: 'Dips', sets: [] }] }
  expect(reopen(update(remote, { status: 'completed' })).exercises).toEqual([{ name: bench.name, sets: [], notes: 'Skipped, sore shoulder' }])
})

test('linking mid-workout alternates from there and warm-ups alternate first', () => {
  const plan = workout({ ...bench, sets: 4, restSec: 0 }, { ...bench, name: 'Row', sets: 2, restSec: 120 })
  const names = (from: LiveSession, count: number) => Array.from({ length: count }, () => {
    const { name, pending } = nextStep(steps(plan, from), from)!
    from = reopen(log(plan, from))
    return name[0] + (pending[0].isWarmup ? 'w' : '') + (rested(from) || '')
  })
  const straight = log(plan, log(plan, session))
  const list = steps(plan, straight)
  expect(names(linkSuperset(straight, list, list), 4)).toEqual(['R', 'B120', 'R', 'B120'])

  const warm = workout({ ...bench, warmupSets: 2, superset: 'A', restSec: 0 }, { ...bench, name: 'Row', warmupSets: 1, superset: 'A' })
  let current: LiveSession = session
  const order = Array.from({ length: 7 }, () => {
    const { name, pending } = nextStep(steps(warm, current), current)!
    current = reopen(log(warm, current))
    return name[0] + (pending[0].isWarmup ? 'w' : '')
  })
  expect(order).toEqual(['Bw', 'Rw', 'Bw', 'B', 'R', 'B', 'R'])
})

test('a drop ends the rest and undoing a set keeps its effort', () => {
  const plan = workout(bench)
  const logged = log(plan, session)
  const dropped = reopen(addDrop(logged, steps(plan, logged)[0]))
  expect(rested(dropped)).toBeLessThanOrEqual(0)
  expect(upcoming(plan, dropped)[0].isDrop).toBe(true)
  const rated = editSet(plan, logged, { exercise: 0, index: 0 }, { ...logged.exercises![0].sets[0], rir: 2 })
  const undone = reopen(reopenSet(plan, rated, lastSet(rated)!))
  expect(upcoming(plan, undone).map(set => set.rir)).toEqual([2, undefined])
})
