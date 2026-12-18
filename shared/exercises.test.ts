import { expect, test } from 'bun:test'
import { byId, library, lookup, resolveExercise, search } from './exercises'

test('each public route, name and alias identifies exactly one movement', () => {
  for (const item of library) {
    expect(item.id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    expect(byId(item.id)).toBe(item)
    for (const label of [item.name, ...item.aliases ?? []]) expect(lookup(label)).toBe(item)
  }
})

test('an explicit link wins over a name, while missing and unknown IDs keep name fallback', () => {
  expect(resolveExercise('Bench press', 'dumbbell-bench-press')?.name).toBe('Dumbbell Bench Press')
  expect(resolveExercise('Bench press', 'unknown')?.id).toBe('barbell-bench-press')
  expect(resolveExercise('Paused bench press')).toBeUndefined()
  expect(search('reverse machine fly')[0].id).toBe('machine-reverse-fly')
  expect(search('seated dumbbell shoulder press')[0].id).toBe('seated-dumbbell-press')
})

test('common spellings and variant names point to the same demos', () => {
  expect(lookup('-bench press')?.id).toBe('barbell-bench-press')
  expect(search('---')).toEqual([])
  expect(search('   ')).toHaveLength(library.length)
  expect(search(' Dumbbell-Farmers-Carry ')[0]).toBe(lookup("Dumbbell Farmer’s Carry")!)
  expect(search('farmers carry')[0].id).toBe('dumbbell-farmers-carry')
  expect(lookup('Cable shrugs')).toBe(lookup('Cable shrug'))
  expect(lookup('Donkey calf raises')?.video).toBeDefined()
})
