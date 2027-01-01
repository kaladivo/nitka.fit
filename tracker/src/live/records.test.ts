import { expect, test } from 'bun:test'
import { isBest, movements, suspicious } from './records'

test('a best beats every comparable set, and a tie is not a best', () => {
  const past = [{ kg: 80, reps: 8 }, { kg: 90, reps: 3 }]
  expect(isBest({ kg: 80, reps: 9 }, past)).toBe(true)
  for (const set of [{ kg: 80, reps: 8 }, { kg: 90, reps: 2 }, { kg: 200, reps: 0 }]) expect(isBest(set, past)).toBe(false)
  expect(isBest({ kg: 100, reps: 8, isWarmup: true }, past)).toBe(false)
  expect(isBest({ kg: 100, reps: 8, isDrop: true }, past)).toBe(false)
  expect(isBest({ kg: 80, reps: 5 }, [{ kg: 100, reps: 5, isWarmup: true }])).toBe(false)
})

test('total, per-hand, unloaded and timed sets are never compared with each other', () => {
  const past = [{ kg: 40, reps: 8 }, { reps: 12 }, { reps: 1, durationSeconds: 40 }]
  expect(isBest({ kgPerHand: 30, reps: 8 }, past)).toBe(false)
  expect(isBest({ reps: 13 }, past)).toBe(true)
  expect(isBest({ reps: 12 }, past)).toBe(false)
  expect(isBest({ kgPerHand: 0, reps: 11 }, past)).toBe(false)
  expect(isBest({ kgPerHand: 0, reps: 13 }, past)).toBe(true)
  expect(isBest({ reps: 1, durationSeconds: 41 }, past)).toBe(true)
  expect(isBest({ reps: 1, durationSeconds: 90, kg: 10 }, past)).toBe(false)
})

test('a likely typing mistake returns the heaviest load so far', () => {
  const past = [{ kg: 135, reps: 5 }, { kgPerHand: 30, reps: 8 }]
  expect(suspicious({ kg: 1350, reps: 5 }, past)).toBe(135)
  expect(suspicious({ kg: 160, reps: 5 }, past)).toBeUndefined()
  expect(suspicious({ kgPerHand: 100, reps: 5 }, past)).toBe(30)
  expect(suspicious({ kg: 1350, reps: 5 }, [])).toBeUndefined()
})

test('a recap groups working sets by movement, across supersets, swaps and unplanned exercises', () => {
  const set = (kg: number, changes = {}) => ({ kg, reps: 8, ...changes })
  const exercises = [
    { name: 'Bench press', sets: [set(20, { isWarmup: true }), set(60)] }, { name: 'Row', sets: [set(50)] },
    { name: 'bench press', sets: [set(62.5), set(50, { isDrop: true })] }, { name: 'Curl', sets: [] },
    { name: 'Row', sets: [{ reps: 1, durationSeconds: 30 }] },
  ]
  expect(movements({ exercises }).map(({ name, sets }) => [name, sets.length])).toEqual([['Bench press', 2], ['Row', 1], ['Row', 1]])
  expect(movements({})).toEqual([])
})
