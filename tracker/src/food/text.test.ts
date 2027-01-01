import { expect, test } from 'bun:test'
import type { Ingredient } from '../../../shared/types'
import { ingredientLine, mentioned, parseIngredients, parseSteps, stepLine } from './text'

test('pasted ingredient lines become amounts, units, names and notes', () => {
  expect(parseIngredients('400 g chicken breast, diced\n2 eggs\n1½ tbsp soy sauce\n- 1/2 onion\n0,5 l milk\nsalt\n200g rice\n2 head-on prawns')).toEqual([
    { name: 'chicken breast', amount: 400, unit: 'g', notes: 'diced' }, { name: 'eggs', amount: 2 },
    { name: 'soy sauce', amount: 1.5, unit: 'tbsp' }, { name: 'onion', amount: 0.5 },
    { name: 'milk', amount: 0.5, unit: 'l' }, { name: 'salt' }, { name: 'rice', amount: 200, unit: 'g' },
    { name: 'head-on prawns', amount: 2 },
  ])
})

test('editing one line keeps what an assistant stored on the others', () => {
  const saved: Ingredient[] = [
    { name: 'Thyme, fresh', amount: 2, unit: 'sprigs', aisle: 'Produce' }, { name: 'Rice', amount: 1200, unit: 'g', aisle: 'Pantry' },
  ]
  const lines = saved.map(ingredientLine)
  expect(parseIngredients(lines.join('\n'), saved)).toEqual(saved)
  expect(parseIngredients([lines[0], '300 g rice'].join('\n'), saved)).toEqual([
    saved[0], { name: 'rice', amount: 300, unit: 'g', aisle: 'Pantry' },
  ])
})

test('steps pick up their timer and survive a round trip', () => {
  const saved = [{ text: 'Simmer the rice.', timerSeconds: 720 }, { text: 'Serve.' }]
  expect(stepLine(saved[0])).toBe('Simmer the rice. (12 min)')
  expect(parseSteps(saved.map(stepLine).join('\n'), saved)).toEqual(saved)
  expect(parseSteps('1. Simmer the rice. (10 min)\nRest for 30 seconds\nBake 1 hour\nServe 4 people')).toEqual([
    { text: 'Simmer the rice.', timerSeconds: 600 }, { text: 'Rest for 30 seconds', timerSeconds: 30 },
    { text: 'Bake 1 hour', timerSeconds: 3600 }, { text: 'Serve 4 people' },
  ])
})

test('a step shows the ingredients it mentions', () => {
  const list = [{ name: 'Chicken breast' }, { name: 'Rice' }, { name: 'Salt' }]
  expect(mentioned('Salt the chicken and fry it.', list).map(i => i.name)).toEqual(['Chicken breast', 'Salt'])
})
