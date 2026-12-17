import { expect, test } from 'bun:test'
import type { Activity, Session } from '../../../shared/types'
import { clock, isStrength, logSet, nextStep, numeric, previousSets, seconds, selectionAfterSet, steps, swap, toggleTimer, update } from './model'

const start = Date.parse('2026-01-01T10:00:00Z')
const session: Session = {
  version: 1, id: 's1', startedAt: new Date(start).toISOString(),
  activity: 'strength', status: 'in_progress', plannedActivityId: 'a1',
}
const bench = { name: 'Bench press', sets: 2, reps: 10, restSec: 60 }
const activity: Activity = { id: 'a1', date: '2026-01-01', activity: 'strength', exercises: [bench] }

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
  const complete = update(final, { status: 'completed' })
  expect(complete.exercises).toEqual([
    { name: 'Bench press', sets: [{ reps: 5, kg: 20, isWarmup: true }, { reps: 10, kg: 60 }] },
    { name: 'DB press', replaces: 'Bench press', sets: [{ reps: 9, kgPerHand: 20 }] },
  ])
  expect(previousSets([complete], 'bench PRESS')).toEqual([{ reps: 10, kg: 60 }])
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

test('an out-of-order selection survives warm-ups and working sets until it is complete', () => {
  const plan = { ...activity, exercises: [bench, { ...bench, name: 'Row' }] }
  let current = session
  let selected: string | undefined = steps(plan, current)[1].slot
  for (const set of [{ reps: 4, isWarmup: true }, { reps: 10 }, { reps: 9 }]) {
    const list = steps(plan, current)
    const step = list.find(item => item.slot === selected)!
    expect(step.name).toBe('Row')
    current = logSet(current, list, step, set)
    selected = selectionAfterSet(list, step, set)
  }
  expect(selected).toBeUndefined()
  expect(nextStep(steps(plan, current))?.name).toBe(bench.name)
})

test('a later superset rotates from the chosen member before returning to earlier work', () => {
  const plan = { ...activity, exercises: [bench, ...['Row', 'Press', 'Curl'].map(name => ({ ...bench, name, superset: 'B' }))] }
  let current = session
  let selected: string | undefined = steps(plan, current)[2].slot
  for (const name of ['Press', 'Curl', 'Row', 'Press', 'Curl', 'Row']) {
    const list = steps(plan, current)
    const step = list.find(item => item.slot === selected)!
    expect(step.name).toBe(name)
    current = logSet(current, list, step, { reps: 10 })
    selected = selectionAfterSet(list, step, { reps: 10 })
  }
  expect(selected).toBeUndefined()
  expect(nextStep(steps(plan, current))?.name).toBe(bench.name)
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
