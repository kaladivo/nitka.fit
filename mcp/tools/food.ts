import { z } from 'zod'
import { monday } from '../../shared/dates.ts'
import { amountText, base, byMealTime, nutrients, shoppingId, shoppingList } from '../../shared/food.ts'
import { formatMeals, formatRecipe } from '../../shared/format.ts'
import type { FitnessRecord, Recipe } from '../../shared/types.ts'
import { byTime, dates, format, inRange, label } from './reads.ts'

const id = z.string().min(1)
const text = z.string().trim().min(1)
const notes = z.string().optional()
const positive = z.number().positive()
const amount = z.number().nonnegative().optional()
const nutrition = { kcal: amount, proteinG: amount, carbsG: amount, fatG: amount }
const removeIds = z.array(id).optional()

export const mealView = dates.safeExtend({ format })
export const recipeView = z.strictObject({ ids: z.array(id).min(1).optional(), query: text.optional(), format })
export const shoppingView = z.strictObject({ weekStart: z.iso.date().optional(), format })

export const recipePatch = z.strictObject({
  recipes: z.array(z.strictObject({
    id,
    name: text.optional(),
    servings: positive.optional(),
    minutes: positive.optional(),
    ingredients: z.array(z.strictObject({
      name: text, amount: positive.optional(), unit: text.optional(), aisle: text.optional(), notes,
    })).optional(),
    steps: z.array(z.strictObject({ text, timerSeconds: z.int().positive().optional() })).optional(),
    perServing: z.strictObject(nutrition).optional(),
    notes,
  })).max(20).optional(),
  removeIds,
})

export const mealPatch = z.strictObject({
  meals: z.array(z.strictObject({
    id,
    date: z.iso.date().optional(),
    slot: text.optional(),
    name: text.optional(),
    recipeId: id.optional(),
    servings: amount,
    proposed: z.boolean().optional(),
    notes,
  })).max(50).optional(),
  removeIds,
})

const wanted = z.union([positive, z.boolean()]).optional()
export const shoppingPatch = z.strictObject({
  weekStart: z.iso.date(),
  items: z.array(z.strictObject({ name: text, unit: text.optional(), extra: wanted, got: wanted })).min(1),
})

export const foodPatch = z.strictObject({
  entries: z.array(z.strictObject({
    id,
    eatenAt: z.iso.datetime({ offset: true }).optional(),
    name: text.optional(),
    plannedMealId: id.optional(),
    anotherPortion: z.boolean().optional(),
    ...nutrition,
    notes,
  })).max(50).optional(),
  removeIds,
})

export function getMeals(record: FitnessRecord, q: z.infer<typeof mealView>) {
  if (q.format === 'json') {
    return JSON.stringify({
      meals: record.meals.filter(m => inRange(m.date, q)).sort(byMealTime),
      food: record.food.filter(f => inRange(f.eatenAt.slice(0, 10), q)).sort(byTime(f => f.eatenAt)),
    })
  }
  return formatMeals(record, q.from ?? '0000-01-01', q.to ?? '9999-12-31') || 'No planned meals or logged food.'
}

function recipeIndex({ id, name, servings, minutes, perServing = {} }: Recipe) {
  const known = nutrients.filter(key => perServing[key] !== undefined).map(key => `${key} ${perServing[key]}`)
  return '- ' + [`${label(name)} (${label(id)})`, 'servings ' + servings, minutes && minutes + ' min',
    known.length && 'per serving ' + known.join(', ')].filter(Boolean).join(' · ')
}

export function getRecipes(record: FitnessRecord, { ids, query, format }: z.infer<typeof recipeView>) {
  const sorted = record.recipes.toSorted((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
  if (!ids && !query) {
    if (format !== 'json') return sorted.map(recipeIndex).join('\n') || 'No saved recipes.'
    return JSON.stringify(sorted.map(({ id, name, servings, minutes, perServing }) =>
      ({ id, name, servings, minutes, perServing })))
  }
  const word = query?.toLowerCase() ?? ''
  const recipes = sorted.filter(r => (!ids || ids.includes(r.id)) &&
    [r, ...r.ingredients].some(({ name }) => name.toLowerCase().includes(word)))
  if (format === 'json') return JSON.stringify(recipes)
  return recipes.map(formatRecipe).join('\n\n') || 'No matching recipes.'
}

/** Meals in the week that the derived list cannot count, apart from leftovers. */
function uncounted(record: FitnessRecord, weekStart: string) {
  return record.meals.filter(m => monday(m.date) === weekStart && m.servings !== 0).sort(byMealTime).flatMap(meal => {
    const reason = meal.proposed ? 'not accepted yet' : !meal.recipeId ? 'no recipe'
      : !record.recipes.some(r => r.id === meal.recipeId) && 'recipe missing'
    return reason ? [{ id: meal.id, date: meal.date, name: meal.name, reason }] : []
  })
}

export function getShoppingList(record: FitnessRecord, q: z.infer<typeof shoppingView>) {
  const weekStart = monday(q.weekStart ?? new Date().toISOString().slice(0, 10))
  const items = shoppingList(record, weekStart).map(line => ({
    ...line,
    // Zero means no amount was given, which an assistant would read as nothing left to buy.
    need: line.need || undefined,
    remaining: line.done ? 0 : line.remaining || undefined,
  }))
  const notIncluded = uncounted(record, weekStart)
  if (q.format === 'json') return JSON.stringify({ weekStart, items, notIncluded })
  const sections = [`## Shopping for the week of ${weekStart}`]
  if (!items.length) sections.push('Nothing on the list.')
  for (const [aisle, lines] of Map.groupBy(items, line => line.aisle ?? 'Other')) {
    sections.push(`### ${label(aisle)}\n` + lines.map(({ name, unit, need, remaining, done, partial, item, meals }) => {
      const quantity = (value: number, of = unit) => label(amountText(value, of))
      return '- ' + [label(name), 'need ' + (need ? quantity(need) + (partial ? ' plus an unspecified amount' : '') : 'unspecified' + (unit ? ` (${label(unit)})` : '')),
        item?.extra && (item.extra === true ? 'extra wanted' : 'of which extra ' + quantity(item.extra, item.unit)),
        item?.got && 'got ' + (item.got === true ? 'all' : quantity(item.got, item.unit)),
        done ? 'done' + (partial && item?.got !== true ? ' for the known amount' : '')
          : remaining && 'remaining ' + quantity(remaining) + (partial ? ' plus an unspecified amount' : ''),
        meals.length && 'for ' + meals.map(label).join(', '),
      ].filter(Boolean).join(' · ')
    }).join('\n'))
  }
  if (notIncluded.length) {
    sections.push('### Not included, so the list may be incomplete\n' + notIncluded.map(m =>
      `- ${m.date} · ${label(m.name)} (${label(m.id)}) · ${m.reason}`).join('\n'))
  }
  return sections.join('\n\n')
}

function once(ids: string[]) {
  if (!ids.length) throw new Error('Nothing to change.')
  if (new Set(ids).size !== ids.length) throw new Error('Specify each item only once.')
}

export function updateRecipes(record: FitnessRecord, { recipes = [], removeIds = [] }: z.infer<typeof recipePatch>) {
  const ids = [...recipes.map(r => r.id), ...removeIds]
  once(ids)
  record.recipes = record.recipes.filter(r => !removeIds.includes(r.id))
  for (const change of recipes) {
    const current = record.recipes.find(r => r.id === change.id)
    if (current) {
      Object.assign(current, change)
      continue
    }
    const { name, servings, ingredients, steps } = change
    if (!name || !servings || !ingredients || !steps) {
      throw new Error(`No recipe ${change.id} yet. New recipes require name, servings, ingredients and steps.`)
    }
    record.recipes.push({ version: 1, ...change, name, servings, ingredients, steps })
  }
  return 'changes to ' + ids.join(', ')
}

export function updateMeals(record: FitnessRecord, { meals = [], removeIds = [] }: z.infer<typeof mealPatch>) {
  const ids = [...meals.map(m => m.id), ...removeIds]
  once(ids)
  record.meals = record.meals.filter(m => !removeIds.includes(m.id))
  for (const { proposed, ...change } of meals) {
    const current = record.meals.find(m => m.id === change.id)
    const { date, name, recipeId } = change
    if (recipeId && recipeId !== current?.recipeId && !record.recipes.some(r => r.id === recipeId)) {
      throw new Error(`Unknown recipe ID ${recipeId}. Save the recipe first.`)
    }
    if (current) {
      Object.assign(current, change)
      // A retried suggestion must not undo the person's acceptance.
      if (proposed === false) delete current.proposed
      continue
    }
    if (!date || !name) throw new Error(`No planned meal ${change.id} yet. New meals require date and name.`)
    record.meals.push({ version: 1, ...change, date, name, ...(proposed && { proposed }) })
  }
  return 'changes to ' + ids.join(', ')
}

export function updateShoppingList(record: FitnessRecord, patch: z.infer<typeof shoppingPatch>) {
  const weekStart = monday(patch.weekStart)
  const items = patch.items.map(item => ({ ...item, id: shoppingId(weekStart, item.name, item.unit) }))
  once(items.map(item => item.id))
  for (const { id, name, unit, ...amounts } of items) {
    if (amounts.extra === undefined && amounts.got === undefined) throw new Error(`Provide extra or got for ${name}.`)
    let current = record.shopping.find(item => item.id === id)
    if (!current) {
      current = { version: 1, id, weekStart, name, ...(unit && { unit }) }
      record.shopping.push(current)
    }
    for (const field of ['extra', 'got'] as const) {
      const value = amounts[field]
      if (value === false) delete current[field]
      else if (value === true) current[field] = true
      else if (value) current[field] = base(value, unit).amount / base(1, current.unit).amount
    }
    if (!current.extra && !current.got) record.shopping = record.shopping.filter(item => item !== current)
  }
  const listed = new Set(shoppingList(record, weekStart).map(line => line.id))
  const unused = items.filter(item => item.got && !listed.has(item.id)).map(item => item.name)
  return `shopping for the week of ${weekStart}.` +
    (unused.length ? ` Not on the list under that name and unit: ${unused.join(', ')}.` : '')
}

export function logFood(record: FitnessRecord, { entries = [], removeIds = [] }: z.infer<typeof foodPatch>) {
  const ids = [...entries.map(e => e.id), ...removeIds]
  once(ids)
  record.food = record.food.filter(f => !removeIds.includes(f.id))
  for (const { anotherPortion, ...change } of entries) {
    const current = record.food.find(f => f.id === change.id)
    const { eatenAt, name, plannedMealId } = change
    if (plannedMealId && plannedMealId !== current?.plannedMealId) {
      if (!record.meals.some(m => m.id === plannedMealId)) throw new Error(`Unknown planned meal ID ${plannedMealId}.`)
      const logged = record.food.find(f => f.plannedMealId === plannedMealId)
      if (logged && !anotherPortion) {
        throw new Error(`This meal is already logged as ${logged.id}. Update that entry by ID, or set anotherPortion: true if more was eaten.`)
      }
    }
    if (current) {
      Object.assign(current, change)
      continue
    }
    if (!eatenAt || !name) throw new Error(`No food entry ${change.id} yet. New entries require name and eatenAt.`)
    record.food.push({ version: 1, ...change, eatenAt, name })
  }
  return 'changes to ' + ids.join(', ')
}
