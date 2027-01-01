import { expect, test } from 'bun:test'
import { linkedToNext, moveAt, removeAt, toggleLink } from './supersets'

// Each word is an exercise name with its superset label, so "1A 2A 3" links the first two.
const read = (text: string) => text.split(' ').map(word => ({ name: word[0], superset: word.slice(1) }))
const show = (list: ReturnType<typeof read>) => list.map(item => item.name + item.superset).join(' ')
const toggle = (text: string, index: number) => show(toggleLink(read(text), index))

test('linking assigns a free letter and grows chains', () => {
  expect(toggle('1 2 3', 0)).toBe('1A 2A 3')
  expect(toggle('1A 2A 3', 1)).toBe('1A 2A 3A')
  expect(toggle('1 2B 3B', 0)).toBe('1B 2B 3B')
  expect(toggle('1A 2A 3 4', 2)).toBe('1A 2A 3B 4B')
  expect(toggle('1a 2a 3 4', 2)).toBe('1a 2a 3B 4B')
  expect(toggle('1A 2A 3B 4B', 1)).toBe('1A 2A 3A 4A')
})

test('unlinking splits a chain and clears exercises left alone', () => {
  expect(toggle('1A 2A', 0)).toBe('1 2')
  expect(toggle('1A 2A 3A', 0)).toBe('1 2A 3A')
  expect(toggle('1A 2A 3A', 1)).toBe('1A 2A 3')
  expect(toggle('1A 2A 3A 4A 5B 6B', 1)).toBe('1A 2A 3C 4C 5B 6B')
})

test('separated members keep their group until the person changes it', () => {
  const list = read('1legs 2 3legs 4legs')
  expect([0, 1, 2, 3].map(index => linkedToNext(list, index))).toEqual([false, false, true, false])
  expect(toggle('1legs 2 3legs 4legs', 2)).toBe('1legs 2 3legs 4')
  expect(toggle('1legs 2 3legs 4legs', 0)).toBe('1legs 2legs 3legs 4legs')
})

test('removing an exercise keeps the rest of its group and clears a lone partner', () => {
  const remove = (text: string, index: number) => show(removeAt(read(text), index))
  expect(remove('1A 2A 3A', 1)).toBe('1A 3A')
  expect(remove('1A 2A 3B 4B', 1)).toBe('1 3B 4B')
  expect(remove('1A 2 3A', 1)).toBe('1A 3A')
  expect(remove('1A 2', 1)).toBe('1A')
})

test('moving swaps linked exercises and carries whole supersets past others', () => {
  const shift = (text: string, index: number, by: -1 | 1) => show(moveAt(read(text), index, by))
  expect(shift('1 2 3', 0, 1)).toBe('2 1 3')
  expect(shift('1A 2A 3', 0, 1)).toBe('2A 1A 3')
  expect(shift('1A 2A 3', 1, 1)).toBe('3 1A 2A')
  expect(shift('1A 2A 3', 2, -1)).toBe('3 1A 2A')
  expect(shift('1A 2A 3B 4B', 2, -1)).toBe('3B 4B 1A 2A')
  expect(shift('1 2', 0, -1)).toBe('1 2')
  expect(shift('1 2', 1, 1)).toBe('1 2')
})
