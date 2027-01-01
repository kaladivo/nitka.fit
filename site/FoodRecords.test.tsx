import { expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { VNode } from 'preact'
import render from 'preact-render-to-string'
import { FoodDetail, MealDetail, RecipeDetail, ShoppingDetail } from './FoodRecords'
import { inspect } from './local'
import { RecordBrowser, shoppingWeeks } from './RecordBrowser'

const examples = join(import.meta.dir, '../protocol/v1/examples')
const { record } = inspect(readdirSync(examples, { recursive: true, encoding: 'utf8' })
  .filter(path => path.endsWith('.json')).map(path => ({ path, content: readFileSync(join(examples, path), 'utf8') })))
const open = () => {}
const text = (view: VNode) => render(view).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const meal = (id: string) => record.meals.find(item => item.id === id)!
const food = (id: string) => record.food.find(item => item.id === id)!

test('a recipe, its planned meals and the food eaten link to each other', () => {
  const recipe = text(<RecipeDetail {...{ record, open }} item={record.recipes[0]} />)
  expect(recipe).toContain('Cook 4 servings · Chicken rice bowl p1 →')
  expect(recipe).toContain('Leftovers · Leftover rice bowl p2 →')
  const dinner = text(<MealDetail {...{ record, open }} item={meal('p1')} />)
  expect(dinner).toContain('Chicken rice bowl r1 →')
  expect(dinner).toContain('Chicken rice bowl f2 →')
  expect(dinner).toContain('Shopping for this week →')
  expect(text(<FoodDetail {...{ record, open }} item={food('f2')} />)).toContain('Chicken rice bowl p1 →')
  const unlinked = { ...record, recipes: [], meals: [] }
  expect(text(<MealDetail record={unlinked} open={open} item={meal('p1')} />)).toContain('Unavailable recipe · r1')
  expect(text(<FoodDetail record={unlinked} open={open} item={food('f2')} />)).toContain('Unavailable meal · p1')
})

test('proposed meals and unknown calories are labelled', () => {
  expect(text(<MealDetail {...{ record, open }} item={meal('p3')} />)).toContain('Proposed')
  expect(text(<MealDetail {...{ record, open }} item={meal('p1')} />)).not.toContain('Proposed')
  const sandwich = text(<FoodDetail {...{ record, open }} item={food('f1')} />)
  expect(sandwich).toContain('Calories unknown')
  expect(sandwich).toContain('620 kcal · partial, known for 1 of 2')
})

test('a shopping week shows the derived list next to the stored items', () => {
  const week = text(<ShoppingDetail {...{ record, open }} item="2026-12-14" />)
  expect(week).toContain('Chicken breast need 800 g · got 500 g · 300 g remaining Chicken rice bowl')
  expect(week).toContain('Dish soap no amount given Added by hand')
  expect(week).toContain('Chicken breast got 500 g 2026-12-14-chicken-breast--g')
  expect(week).toContain('Proposed · Oats with berries p3 →')
  const browse = (weeks: typeof record) => text(<RecordBrowser record={weeks} group="shopping" index={0} choose={open} />)
  expect(browse(record)).toBe('')
  const next = { ...record.shopping[0], id: 'next', weekStart: '2026-12-21' }
  expect(browse({ ...record, shopping: [next, ...record.shopping] })).toContain('All shopping weeks')
})

test('a planned week has a shopping list before anything is ticked', () => {
  const planned = { ...record, shopping: [] }
  expect(shoppingWeeks(planned)).toEqual(['2026-12-14'])
  expect(text(<ShoppingDetail record={planned} open={open} item="2026-12-14" />)).toContain('Chicken breast need 800 g · 800 g remaining')
})
