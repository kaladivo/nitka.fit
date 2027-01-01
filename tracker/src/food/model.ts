import { portion } from '../../../shared/food'
import type { FitnessRecord, FoodEntry, Meal, Nutrition } from '../../../shared/types'
import { id, timestamp, ymd } from '../record'

export type FoodPage = { kind: 'meal'; id: string } | { kind: 'plan'; id?: string; date: string; recipeId?: string; servings?: number }
  | { kind: 'recipes' } | { kind: 'recipe'; id: string } | { kind: 'edit-recipe'; id?: string }
  | { kind: 'shopping'; date: string } | { kind: 'suggestions' }
  | { kind: 'cook'; recipeId: string; mealId?: string; servings?: number }
  | { kind: 'log'; id?: string; mealId?: string; recipeId?: string; date: string }
export type Navigate = (page?: FoodPage, mode?: 'replace' | 'finish') => void

const hours: Record<string, string> = { breakfast: '08:00', lunch: '12:30', dinner: '19:00', snack: '16:00' }

/** Logging today, or a meal eaten ahead of its day, means now. An earlier day gets the meal's usual hour, in this device's time zone. */
export function eatenAt(date: string, slot = '') {
  return date >= ymd() ? timestamp() : timestamp(new Date(date + 'T' + (hours[slot.toLowerCase()] ?? '12:00')))
}

export const recipeOf = (record: FitnessRecord, item: { recipeId?: string }) => record.recipes.find(r => r.id === item.recipeId)

export function logged(record: FitnessRecord, meal: Meal, servings = 1): FoodEntry {
  const recipe = recipeOf(record, meal)
  return {
    version: 1, id: id(), eatenAt: eatenAt(meal.date, meal.slot), name: meal.name, plannedMealId: meal.id,
    ...(recipe && portion(recipe, servings)),
  }
}

export function suggestions(record: FitnessRecord) {
  return record.meals.filter(m => m.proposed)
}

export function accept(meals: Meal[], accepted: Meal[]) {
  const ids = new Set(accepted.map(m => m.id))
  return meals.map(meal => {
    if (!ids.has(meal.id)) return meal
    const { proposed, ...rest } = meal
    return rest
  })
}

/** Applies only what the person changed in a form, so an edit that synced meanwhile survives. */
export function merge<T extends object>(live: T | undefined, opened: T | undefined, edited: T): T {
  if (!live || !opened) return edited
  const before = new Map(Object.entries(opened))
  const changed = Object.entries(edited).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(before.get(key)))
  return { ...live, ...Object.fromEntries(changed) }
}

/** Most recent first, one per name, with the portion last logged. */
export function recentFoods(food: FoodEntry[]): (Nutrition & { name: string })[] {
  const recent = new Map<string, FoodEntry>()
  for (const entry of food.toSorted((a, b) => Date.parse(b.eatenAt) - Date.parse(a.eatenAt))) {
    const key = entry.name.trim().toLowerCase()
    if (!recent.has(key)) recent.set(key, entry)
  }
  return [...recent.values()]
}
