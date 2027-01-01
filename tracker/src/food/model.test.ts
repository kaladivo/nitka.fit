import { expect, test } from 'bun:test'
import { emptyRecord, type Meal } from '../../../shared/types'
import { accept, logged, recentFoods } from './model'

const meal: Meal = { version: 1, id: 'p', date: '2026-12-15', slot: 'dinner', name: 'Curry', recipeId: 'r', servings: 4, proposed: true }

test('logging a planned meal records one serving, not the whole pot', () => {
  const recipe = { version: 1 as const, id: 'r', name: 'Curry', servings: 4, ingredients: [], steps: [], perServing: { kcal: 600 } }
  const entry = logged({ ...emptyRecord(), recipes: [recipe] }, meal)
  expect(entry).toMatchObject({ name: 'Curry', plannedMealId: 'p', kcal: 600 })
  expect(entry.eatenAt).toStartWith('2026-12-15T19:00:00')
  expect(entry).not.toHaveProperty('proteinG')
})

test('accepting one suggestion leaves the rest waiting', () => {
  const other = { ...meal, id: 'q' }
  const [first, second] = accept([meal, other], [meal])
  expect(first).not.toHaveProperty('proposed')
  expect(second).toBe(other)
})

test('recent foods list each name once with its latest values', () => {
  const food = (id: string, name: string, hour: string, kcal: number) =>
    ({ version: 1 as const, id, name, kcal, eatenAt: '2026-12-15T' + hour + ':00:00Z' })
  expect(recentFoods([food('a', 'Coffee', '08', 10), food('b', 'Toast', '09', 200), food('c', 'coffee ', '15', 60)]).map(f => f.kcal)).toEqual([60, 200])
})
