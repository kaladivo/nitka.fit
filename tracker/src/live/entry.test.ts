import { expect, test } from 'bun:test'
import { barFor, type Step } from './model'
import { fieldPatch, loadable, nudge, platesPerSide, press, readTime, typedPatch, usesHands, validField, type Entry, type Field } from './entry'

const entry = (field: Field, text = '', fresh = false, hand = false): Entry => ({ field, text, hand, fresh })
const type = (field: Field, keys: string[], text?: string) => keys.reduce(press, entry(field, text, text !== undefined)).text

test('time fills minutes and seconds from the right and deletes the same way', () => {
  for (const [text, seconds] of [['90', 90], ['130', 90], ['1:30', 90], ['01:30', 90], ['1:00:05', 3605], ['', 0]] as const) {
    expect(readTime(text)).toBe(seconds)
  }
  expect(type('time', ['1', '3', '0'])).toBe('01:30')
  expect(type('time', ['9', '0'])).toBe('00:90')
  expect(type('time', ['4', '5'], '01:30')).toBe('00:45')
  expect(type('time', ['1', '3', '0', 'back'])).toBe('00:13')
  expect(type('time', ['5', 'back'])).toBe('')
  expect(type('time', ['back'], '01:30')).toBe('')
  for (const text of ['', '00:00', 'abc', ':']) expect(validField('time', text)).toBe(false)
})

test('loads take one decimal point, a comma and up to six characters', () => {
  expect(type('load', ['.', '5'])).toBe('0.5')
  expect(type('load', ['0', '7'])).toBe('7')
  expect(type('load', ['0', '.', '5'])).toBe('0.5')
  expect(type('load', ['4', '2', '.', '.', '5'])).toBe('42.5')
  expect(type('load', ['6'], '100')).toBe('6')
  expect(type('load', [...'12345678'])).toBe('123456')
  expect(fieldPatch(entry('load', '42,5'))).toEqual({ kg: 42.5 })
  expect(fieldPatch(entry('load', '42.', false, true))).toEqual({ kgPerHand: 42 })
  expect(fieldPatch(entry('load', '', false, true))).toEqual({ kg: null })
  for (const text of ['', '8.5', '-1', 'x']) expect(fieldPatch(entry('reps', text))).toBeUndefined()
})

test('a load stays per hand while its field is cleared and typed again', () => {
  const set = { reps: 10, kgPerHand: 22 }
  const cleared = press(entry('load', '22', true, true), 'back')
  expect(typedPatch(set, cleared)).toEqual({ kg: null })
  expect(typedPatch({ reps: 10 }, ['2', '4'].reduce(press, cleared))).toEqual({ kgPerHand: 24 })
  expect(typedPatch(set, entry('load', '22', true, true))).toBeUndefined()
  expect(typedPatch(set, entry('load', '22', true, false))).toEqual({ kg: 22 })
  expect(typedPatch({ reps: 10 }, entry('load', '', true, true))).toBeUndefined()
})

test('a table counts per hand like its sets, then your choice, then the sets before', () => {
  const step = (perHand?: boolean) => ({ perHand }) as Step
  const hand = [{ reps: 8, kgPerHand: 20 }]
  const total = [{ reps: 8, kg: 40 }]
  const empty = [{ reps: 8 }]
  expect(usesHands({ step: step(false), upcoming: hand, recent: [], previous: total })).toBe(true)
  expect(usesHands({ step: step(true), upcoming: empty, recent: total, previous: [] })).toBe(true)
  expect(usesHands({ step: step(), upcoming: empty, recent: [], previous: hand })).toBe(true)
  expect(usesHands({ step: step(), upcoming: empty, recent: total, previous: hand })).toBe(false)
})

test('nudging starts from zero, stays exact and never goes below the minimum', () => {
  const steps = [['load', '', 2.5, '2.5'], ['load', '1.25', -2.5, '0'], ['load', '0.1', 0.2, '0.3'], ['load', '42,5', 2.5, '45'],
    ['reps', '1', -1, '1'], ['time', '00:58', 5, '01:03'], ['time', '00:03', -5, '00:01'], ['time', '1:00:05', 5, '1:00:10']] as const
  for (const [field, text, by, expected] of steps) expect(nudge(entry(field, text), by)).toMatchObject({ text: expected, fresh: true })
})

test('plates match the bar, or nothing when the load cannot be built', () => {
  expect(platesPerSide(102.5, 20)).toEqual([25, 15, 1.25])
  expect(platesPerSide(20, 20)).toEqual([])
  for (const total of [15, 21, 61.3, NaN]) expect(platesPerSide(total, 20)).toBeUndefined()
  expect(barFor({ name: 'Barbell bench press' })).toBe(20)
  expect(barFor({ name: 'My own lift' })).toBeUndefined()
})

test('the nearest loads the plates can make', () => {
  expect(loadable(101, 20)).toEqual([100, 102.5])
  expect(loadable(21, 20)).toEqual([20, 22.5])
})
