import { expect, test } from 'bun:test'
import { amountText, portion, shoppingId, shoppingList, total } from './food'
import { formatMeals, getFitnessContext } from './format'
import { emptyRecord, type FitnessRecord, type Meal, type Recipe, type ShoppingItem } from './types'
import { parseFiles, validateRecord } from './validate'

const weekStart = '2026-12-14'
const curry: Recipe = {
  version: 1, id: 'curry', name: 'Curry', servings: 2, steps: [{ text: 'Cook' }],
  ingredients: [
    { name: 'Chicken breast', amount: 400, unit: 'g', aisle: 'Meat' }, { name: 'Onion', amount: 1 }, { name: 'Salt' },
  ],
  perServing: { kcal: 600, proteinG: 41.5 },
}
const meal = (id: string, patch: Partial<Meal> = {}): Meal =>
  ({ version: 1, id, date: '2026-12-15', name: 'Curry', recipeId: 'curry', ...patch })
const item = (name: string, patch: Partial<ShoppingItem>): ShoppingItem =>
  ({ version: 1, id: shoppingId(weekStart, name, patch.unit), weekStart, name, ...patch })
const record = (patch: Partial<FitnessRecord>): FitnessRecord => ({ ...emptyRecord(), recipes: [curry], ...patch })
const find = (r: FitnessRecord, name: string) => shoppingList(r, weekStart).find(l => l.name.toLowerCase() === name)

test('shopping adds up accepted meals in the week, scaled to the servings being cooked', () => {
  const stew: Recipe = { ...curry, id: 'stew', ingredients: [{ name: 'chicken  breast', amount: 0.5, unit: 'kg' }, { name: 'Onion', amount: 200, unit: 'g' }] }
  const list = record({ recipes: [curry, stew], meals: [
    meal('a', { servings: 4 }), meal('b', { name: 'Stew', recipeId: 'stew' }), meal('leftovers', { servings: 0 }),
    meal('maybe', { proposed: true }), meal('next', { date: '2026-12-21' }), meal('deleted', { recipeId: 'gone' }),
  ] })
  expect(find(list, 'chicken breast')).toMatchObject({ need: 1300, unit: 'g', aisle: 'Meat', meals: ['Curry', 'Stew'] })
  expect(shoppingList(list, weekStart).filter(l => l.name === 'Onion').map(l => [l.need, l.unit])).toEqual([[2, undefined], [200, 'g']])
  expect(find(list, 'salt')).toMatchObject({ need: 0, done: false })
})

test('a tick remembers the amount, so a bigger plan asks only for the difference', () => {
  const shopping = [item('chicken breast', { unit: 'kg', got: 0.4 }), item('Salt', { got: true }), item('Dish soap', { extra: true })]
  const before = record({ meals: [meal('a')], shopping })
  expect(find(before, 'chicken breast')).toMatchObject({ done: true, remaining: 0 })
  const after = record({ meals: [meal('a', { servings: 4 })], shopping })
  expect(find(after, 'chicken breast')).toMatchObject({ need: 800, remaining: 400, done: false })
  expect(find(after, 'salt')?.done).toBe(true)
  const removed = shoppingList(record({ shopping }), weekStart)
  expect(removed.map(l => l.name)).toEqual(['Dish soap'])
})

test('an ingredient without an amount joins the measured line and marks it as a minimum', () => {
  const roast: Recipe = { ...curry, id: 'roast', ingredients: [{ name: 'chicken breast' }] }
  const list = record({ recipes: [roast, curry], meals: [meal('b', { name: 'Roast', recipeId: 'roast' }), meal('a')],
    shopping: [item('Chicken breast', { unit: 'g', got: 250 })] })
  expect(shoppingList(list, weekStart).filter(l => l.name === 'Chicken breast'))
    .toMatchObject([{ need: 400, remaining: 150, partial: true, done: false, meals: ['Curry', 'Roast'] }])
})

test('shopping IDs are stable, safe filenames that keep names and units apart', () => {
  expect(shoppingId(weekStart, ' Chicken  Breast ', 'KG ')).toBe('2026-12-14-chicken-breast--g')
  expect(shoppingId(weekStart, 'Half/half', 'T')).not.toBe(shoppingId(weekStart, 'half half', 't'))
  expect(shoppingId(weekStart, 'rice g')).not.toBe(shoppingId(weekStart, 'rice', 'g'))
  const saved = [item('Half/half', { extra: 2, unit: 'fl. oz' }), item('Jogurt 3,5 % bílý', { extra: true })]
  const files = saved.map(s => ({ path: 'shopping/' + s.id + '.json', content: JSON.stringify(s) }))
  expect(parseFiles(files)).toMatchObject({ errors: [], record: { shopping: saved } })
})

test('amounts read the way a cook would say them', () => {
  expect([amountText(1300, 'g'), amountText(0.25, 'l'), amountText(1.5, 'tbsp'), amountText(0.5), amountText(3), amountText(1, 'cloves'), amountText(2, 'cloves')])
    .toEqual(['1.3 kg', '250 ml', '1½ tbsp', '½', '3', '1 clove', '2 cloves'])
})

test('unknown nutrition stays unknown in portions, totals and the assistant view', () => {
  expect(portion(curry, 1.5)).toEqual({ kcal: 900, proteinG: 62 })
  const at = '2026-12-15T12:00:00+01:00'
  const food = [
    { version: 1 as const, id: 'f1', eatenAt: at, name: 'Curry', plannedMealId: 'a', kcal: 600 },
    { version: 1 as const, id: 'f2', eatenAt: at, name: 'Sandwich' },
    { version: 1 as const, id: 'f3', eatenAt: at, name: 'Water', kcal: 0 },
  ]
  expect(total(food, 'kcal')).toEqual({ sum: 600, known: 2, entries: 3 })
  const view = formatMeals(record({ meals: [meal('a')], food }), weekStart, '2026-12-20')
  expect(view).toContain('Curry (a) · recipe (curry) · logged (f1)')
  expect(view).toContain('3 entries · 600 kcal (partial, 2 of 3)')
  expect(view).toContain('Sandwich (f2) · calories unknown')
  expect(getFitnessContext(record({ food: [food[1]] }), '2026-12-15')).toContain('Eaten today · 1 entry · calories unknown')
  expect(getFitnessContext(emptyRecord(), '2026-12-15')).not.toContain('## Food')
})

test('bad food documents are rejected one at a time and a missing recipe is allowed', () => {
  const json = (path: string, value: unknown) => ({ path, content: JSON.stringify(value) })
  const bad = [
    json('recipes/curry.json', { ...curry, servings: 0 }), json('recipes/other.json', curry),
    json('meals/2026-12-16-a.json', meal('a')), json('shopping/x.json', { ...item('x', { extra: true }), id: 'x', weekStart: '2026-12-15' }),
    json('food/2026-12-15-f.json', { version: 1, id: 'f', eatenAt: '2026-12-15T12:00:00Z', name: 'Tea', kcal: -1 }),
  ]
  const { errors, record: parsed } = parseFiles([...bad, json('meals/2026-12-15-a.json', meal('a'))])
  expect(errors).toHaveLength(bad.length)
  expect(parsed.meals).toHaveLength(1)
  expect(validateRecord(parsed)).toEqual([])
})
