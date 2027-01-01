import { expect, test } from 'bun:test'
import type { Ingredient } from '../../../shared/types'
import { clockTime, hasAmount, ingredientLine, mentioned, number, parseIngredients, parseSteps, stepLine, timer } from './text'

test('pasted ingredient lines become amounts, units, names and notes', () => {
  expect(parseIngredients('400 g chicken breast, diced\n2 eggs\n1½ tbsp soy sauce\n- 1/2 onion\n0,5 l milk\nsalt\n200g rice\n2 head-on prawns')).toEqual([
    { name: 'chicken breast', amount: 400, unit: 'g', notes: 'diced' }, { name: 'eggs', amount: 2 },
    { name: 'soy sauce', amount: 1.5, unit: 'tbsp' }, { name: 'onion', amount: 0.5 },
    { name: 'milk', amount: 0.5, unit: 'l' }, { name: 'salt' }, { name: 'rice', amount: 200, unit: 'g' },
    { name: 'head-on prawns', amount: 2 },
  ])
})

test('mixed fractions count, and amounts that can’t be scaled stay as typed', () => {
  expect(parseIngredients('1 1/2 cups flour\n1 tbsp. sugar\n2-3 carrots, sliced\n100g/4oz butter')).toEqual([
    { name: 'flour', amount: 1.5, unit: 'cups' }, { name: 'sugar', amount: 1, unit: 'tbsp' },
    { name: '2-3 carrots', notes: 'sliced' }, { name: '100g/4oz butter' },
  ])
  expect(parseIngredients('2% milk\n7up\n2 x 400 g tins tomatoes\n1/0 cup rice\n, diced\n0,125 l milk\n1,250 kg beef\n1 clove garlic\n2 tablespoons oil\n2 to 3 carrots\n1 bunch basil')).toEqual([
    { name: '2% milk' }, { name: '7up' }, { name: '2 x 400 g tins tomatoes' }, { name: '1/0 cup rice' }, { name: ', diced' },
    { name: 'milk', amount: 0.125, unit: 'l' }, { name: 'beef', amount: 1.25, unit: 'kg' },
    { name: 'garlic', amount: 1, unit: 'cloves' }, { name: 'oil', amount: 2, unit: 'tbsp' },
    { name: '2 to 3 carrots' }, { name: 'basil', amount: 1, unit: 'bunches' },
  ])
})

test('numbers and times read the way people type them', () => {
  expect(['1,250', '12,5', '650 kcal', '1h 30', '-50', 'abc', ''].map(number)).toEqual([1250, 12.5, 650, undefined, undefined, undefined, undefined])
  expect(['8:30', '1930', '09.05', '25:00', 'noon'].map(clockTime)).toEqual(['08:30', '19:30', '09:05', undefined, undefined])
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
  const herbs = [{ name: 'parsley', amount: 2, unit: 'bunches' }, { name: 'basil', amount: 1, unit: 'bunch' }]
  expect(parseIngredients('2 bunches parsley\n1 bunch basil, chopped', herbs)).toEqual([herbs[0], { ...herbs[1], notes: 'chopped' }])
  const split = [{ name: 'basil', amount: 1, unit: 'bunch' }, { name: 'basil', amount: 2, unit: 'bunches' }]
  expect(parseIngredients('1 bunch basil\n2 bunches basil, chopped', split)).toEqual([split[0], { ...split[1], notes: 'chopped' }])
  const celery = { name: 'celery', amount: 1, unit: 'stalks', aisle: 'Produce' }
  expect(ingredientLine(celery)).toBe('1 stalk celery')
  expect(parseIngredients('1 stalk celery, chopped', [celery])).toEqual([{ ...celery, notes: 'chopped' }])
})

test('steps pick up their timer and survive a round trip', () => {
  const saved = [{ text: 'Simmer the rice.', timerSeconds: 720 }, { text: 'Serve.' }]
  expect(stepLine(saved[0])).toBe('Simmer the rice. (12 min)')
  expect(parseSteps(saved.map(stepLine).join('\n'), saved)).toEqual(saved)
  expect(['Roast 1h30m', 'Roast 1h30', 'Turn after 1 hour. (30 minutes)', 'Bake 40 min (turn after 20 min)'].map(timer)).toEqual([5400, 5400, 1800, 2400])
  expect(['Bake at 200 °C for 20-25 min', 'Bake at 180°C for 1h30', 'Preheat to 350F.', 'Bake at 180c for 30 min', 'Add 1 c. flour', 'Simmer in 360 ml of water for 12 min', 'Add ½ cup water'].map(hasAmount)).toEqual([false, false, false, false, true, true, true])
  expect(parseSteps('Turn after 1 hour. (30 min)\n(12 min)')).toEqual([
    { text: 'Turn after 1 hour.', timerSeconds: 1800 }, { text: '(12 min)', timerSeconds: 720 },
  ])
  expect(parseSteps('1. Simmer the rice. (10 min)\nRest for 30 seconds\nBake 1 hour\nServe 4 people')).toEqual([
    { text: 'Simmer the rice.', timerSeconds: 600 }, { text: 'Rest for 30 seconds', timerSeconds: 30 },
    { text: 'Bake 1 hour', timerSeconds: 3600 }, { text: 'Serve 4 people' },
  ])
})

test('a timer covers the whole duration in a step', () => {
  expect(['Simmer 1.5 hours', 'Bake 1 1/2 hours', 'Rest 1 hour 30 minutes', 'Rest 1/2 hour', 'Fry 1½ min', 'Bake 1 hour at 200 °C', 'Add 2 onions'].map(timer))
    .toEqual([5400, 5400, 5400, 1800, 90, 3600, undefined])
})

test('a step shows the ingredients it mentions', () => {
  const list = [{ name: 'Chicken breast' }, { name: 'Rice' }, { name: 'Salt' }]
  expect(mentioned('Salt the chicken and fry it.', list).map(i => i.name)).toEqual(['Chicken breast', 'Salt'])
  expect(mentioned('Fry the chicken.', [{ name: 'Chicken' }, { name: 'Chicken stock' }]).map(i => i.name)).toEqual(['Chicken'])
})
