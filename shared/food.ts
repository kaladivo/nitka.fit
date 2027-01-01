import { monday } from './dates'
import type { FitnessRecord, FoodEntry, Ingredient, Meal, Nutrition, Recipe, ShoppingItem } from './types'

export const nutrients = ['kcal', 'proteinG', 'carbsG', 'fatG'] as const
export const slots = ['breakfast', 'lunch', 'dinner', 'snack']
const round = (n: number) => Math.round(n * 100) / 100

/** Folds kg and l into g and ml so the same ingredient adds up. No other units convert. */
export function base(amount: number, unit = '') {
  const name = unit.trim()
  const metric = /^(kg|g|l|ml)$/i.exec(name)?.[0].toLowerCase()
  if (metric === 'kg' || metric === 'l') return { amount: amount * 1000, unit: metric === 'kg' ? 'g' : 'ml' }
  return { amount, unit: metric ?? (name || undefined) }
}

const slug = (text: string) => text.trim().replace(/[\s\\/\x00-\x1f\x7f.,:;'"()-]+/g, '-').replace(/^-|-$/g, '')

/** The same week, name and unit always share an ID, so two offline ticks land on one item. */
export function shoppingId(weekStart: string, name: string, unit?: string) {
  const measured = base(1, unit).unit
  return [weekStart + '-' + slug(name.toLowerCase()), measured && slug(measured)].filter(Boolean).join('--')
}

export function amountText(amount: number, unit?: string) {
  const value = base(amount, unit)
  if (value.unit === 'g' || value.unit === 'ml') {
    if (value.amount >= 1000) return round(value.amount / 1000) + (value.unit === 'g' ? ' kg' : ' l')
    return Math.round(value.amount * 10) / 10 + ' ' + value.unit
  }
  const whole = Math.floor(amount)
  const fraction = { 0.25: '¼', 0.33: '⅓', 0.5: '½', 0.67: '⅔', 0.75: '¾' }[round(amount - whole)]
  const name = amount <= 1 ? unit?.replace(/(?<=[a-z]{2}[^s])s$/, '') : unit
  return (fraction ? (whole || '') + fraction : round(amount)) + (name ? ' ' + name : '')
}

export function ingredientText({ amount, unit }: Ingredient, factor = 1) {
  return amount === undefined ? '' : amountText(amount * factor, unit)
}

export type ShoppingLine = {
  id: string; name: string; unit?: string; aisle?: string; meals: string[]
  need: number; remaining: number; done: boolean; item?: ShoppingItem
  /** Another recipe or extra wants this too without saying how much, so `need` is a minimum. */
  partial: boolean
}

const loose = ({ amount, unit }: Ingredient) => !amount && !unit

/** The line an ingredient belongs to. Without an amount or unit it joins any line with its name. */
export function findLine(lines: ShoppingLine[], weekStart: string, ingredient: Ingredient) {
  const id = shoppingId(weekStart, ingredient.name, ingredient.unit)
  return lines.find(line => line.id === id) ?? (loose(ingredient) ? lines.find(line => line.id.startsWith(id + '--')) : undefined)
}

export function shoppingList(record: FitnessRecord, weekStart: string): ShoppingLine[] {
  const recipes = new Map(record.recipes.map(r => [r.id, r]))
  const lines = new Map<string, ShoppingLine>()
  const unspecified = new Set<ShoppingLine>()
  const wanted: { ingredient: Ingredient; meal: Meal; factor: number }[] = []
  function line(name: string, unit?: string) {
    const id = shoppingId(weekStart, name, unit)
    const current = lines.get(id) ?? { id, name, unit: base(1, unit).unit, meals: [], need: 0, remaining: 0, done: false, partial: false }
    lines.set(id, current)
    return current
  }
  for (const meal of record.meals) {
    const recipe = meal.recipeId && recipes.get(meal.recipeId)
    if (!recipe || meal.proposed || meal.servings === 0 || monday(meal.date) !== weekStart) continue
    for (const ingredient of recipe.ingredients) wanted.push({ ingredient, meal, factor: (meal.servings ?? recipe.servings) / recipe.servings })
  }
  // Measured ingredients first, so "salt" can join "2 tsp salt" whichever recipe comes first.
  wanted.sort((a, b) => Number(loose(a.ingredient)) - Number(loose(b.ingredient)))
  for (const { ingredient, meal, factor } of wanted) {
    const { name, unit, amount, aisle } = ingredient
    const entry = findLine([...lines.values()], weekStart, ingredient) ?? line(name, unit)
    if (amount) entry.need += base(amount, unit).amount * factor
    else unspecified.add(entry)
    entry.aisle ??= aisle
    if (!entry.meals.includes(meal.name)) entry.meals.push(meal.name)
  }
  for (const item of record.shopping) {
    if (item.weekStart !== weekStart) continue
    if (!item.extra && !lines.has(shoppingId(weekStart, item.name, item.unit))) continue
    const entry = line(item.name, item.unit)
    entry.item = item
    if (typeof item.extra === 'number') entry.need += base(item.extra, item.unit).amount
    else if (item.extra) unspecified.add(entry)
  }
  for (const entry of lines.values()) {
    const got = entry.item?.got
    entry.need = round(entry.need)
    entry.partial = entry.need > 0 && unspecified.has(entry)
    entry.remaining = typeof got === 'number' ? Math.max(0, round(entry.need - base(got, entry.item?.unit).amount)) : entry.need
    entry.done = got === true || got !== undefined && !entry.remaining
  }
  return [...lines.values()].sort((a, b) => a.name.localeCompare(b.name))
}

export function dayFood(record: FitnessRecord, date: string) {
  return record.food.filter(f => f.eatenAt.slice(0, 10) === date)
    .sort((a, b) => Date.parse(a.eatenAt) - Date.parse(b.eatenAt) || a.id.localeCompare(b.id))
}

/** Sums only what was recorded. `known` tells readers how much of the day the total covers. */
export function total(entries: FoodEntry[], nutrient: keyof Nutrition) {
  const values = entries.map(e => e[nutrient]).filter(value => value !== undefined)
  return { sum: round(values.reduce((a, b) => a + b, 0)), known: values.length, entries: entries.length }
}

export function portion({ perServing = {} }: Recipe, servings: number): Nutrition {
  return Object.fromEntries(nutrients.flatMap(key =>
    perServing[key] === undefined ? [] : [[key, Math.round(perServing[key] * servings)]]))
}

export function byMealTime(a: Meal, b: Meal) {
  const order = ({ slot }: Meal) => {
    const index = slots.indexOf(slot?.toLowerCase() ?? '')
    return index < 0 ? slots.length : index
  }
  return a.date.localeCompare(b.date) || order(a) - order(b) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
}
