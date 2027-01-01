import { amountText, nutrients } from '../../../shared/food'
import type { Ingredient, Nutrition, Recipe } from '../../../shared/types'

const units = ['g', 'kg', 'ml', 'l', 'tsp', 'tbsp', 'cup', 'cups', 'oz', 'lb', 'clove', 'cloves', 'slice', 'slices',
  'can', 'cans', 'tin', 'tins', 'pack', 'packs', 'head', 'bunch', 'pinch', 'handful']
const fractions: Record<string, number> = { '¼': 0.25, '⅓': 1 / 3, '½': 0.5, '⅔': 2 / 3, '¾': 0.75 }

export function number(text: string) {
  const value = text.trim() ? Number(text.trim().replace(',', '.')) : NaN
  return Number.isFinite(value) && value >= 0 ? value : undefined
}

function amount(text: string) {
  const [, whole, fraction, top, bottom] = /^(\d*(?:[.,]\d+)?)\s*([¼⅓½⅔¾])?$|^(\d+)\/(\d+)$/.exec(text) ?? []
  if (bottom) return Number(top) / Number(bottom) || undefined
  return (number(whole ?? '') ?? 0) + (fractions[fraction] ?? 0) || undefined
}

export function ingredientLine({ name, amount, unit, notes }: Ingredient) {
  return [amount !== undefined && amountText(amount, unit), name].filter(Boolean).join(' ') + (notes ? ', ' + notes : '')
}

function ingredient(line: string): Ingredient {
  const [, quantity, rest] = /^([\d.,/]*\s?[¼⅓½⅔¾]|[\d.,/]+)\s*(.+)$/.exec(line) ?? []
  const value = quantity && amount(quantity.trim())
  const [text, ...notes] = (value ? rest : line).split(/,\s+/)
  const [first, ...words] = text.split(/\s+/)
  const unit = value && words.length && units.includes(first.toLowerCase()) ? first : undefined
  return {
    name: unit ? words.join(' ') : text, ...(value && { amount: value }), ...(unit && { unit }),
    ...(notes.length && { notes: notes.join(', ') }),
  }
}

const lines = (text: string) => text.split(/\r?\n/).map(line => line.trim().replace(/^[-•*]\s+/, '')).filter(Boolean)

/** One ingredient per line. Untouched lines keep their original fields, and a known name keeps its aisle. */
export function parseIngredients(text: string, previous: Ingredient[] = []): Ingredient[] {
  const original = new Map(previous.map(item => [ingredientLine(item), item]))
  const aisles = new Map(previous.map(item => [item.name.toLowerCase(), item.aisle]))
  return lines(text).map(line => {
    const kept = original.get(line)
    if (kept) return kept
    const item = ingredient(line)
    const aisle = aisles.get(item.name.toLowerCase())
    return aisle ? { ...item, aisle } : item
  })
}

const duration = /(\d+)\s*(seconds?|secs?|s|minutes?|mins?|hours?|hrs?|h)\b/i
function timer(text: string) {
  const [, count, unit] = duration.exec(text) ?? []
  return count ? Number(count) * (/^s/i.test(unit) ? 1 : /^m/i.test(unit) ? 60 : 3600) || undefined : undefined
}

export function stepLine({ text, timerSeconds }: Recipe['steps'][number]) {
  if (!timerSeconds || timer(text) === timerSeconds) return text
  return text + ' (' + (timerSeconds % 60 ? timerSeconds + ' s' : timerSeconds / 60 + ' min') + ')'
}

/** One step per line. The first duration in a line becomes its timer. */
export function parseSteps(text: string, previous: Recipe['steps'] = []): Recipe['steps'] {
  const original = new Map(previous.map(step => [stepLine(step), step]))
  return lines(text).map(line => {
    const kept = original.get(line)
    if (kept) return kept
    const timerSeconds = timer(line)
    const text = line.replace(/^\d+[.)]\s+/, '').replace(/\s*\(\d+\s*(s|min|h)\)$/, '')
    return { text, ...(timerSeconds && { timerSeconds }) }
  })
}

const words = (text: string) => text.toLowerCase().split(/[\s.,;:!?()/-]+/).map(word => word.replace(/s$/, ''))
  .filter(word => word.length > 2 && word !== 'and' && word !== 'the')

/** Ingredients a step mentions, so their amounts can sit next to it. */
export function mentioned(text: string, ingredients: Ingredient[]) {
  const said = new Set(words(text))
  return ingredients.filter(({ name }) => words(name).some(word => said.has(word)))
}

const labels = { kcal: '\u00a0kcal', proteinG: '\u00a0g protein', carbsG: '\u00a0g carbs', fatG: '\u00a0g fat' }
export function nutritionText(values: Nutrition = {}) {
  return nutrients.filter(key => values[key] !== undefined).map(key => values[key]!.toLocaleString('en') + labels[key]).join(' · ')
}
