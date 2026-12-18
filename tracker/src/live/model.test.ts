import { expect, test } from 'bun:test'
import type { Activity, Session } from '../../../shared/types'
import { clock, editSet, exerciseGroups, isStrength, logSet, nextStep, numeric, previousSets, seconds, selectStep, steps, swap, toggleTimer, update, type LiveSession } from './model'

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
