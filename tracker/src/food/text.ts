import { amountText, nutrients } from '../../../shared/food'
import type { Ingredient, Nutrition, Recipe } from '../../../shared/types'

// Each spelling maps to one stored unit, so "1 clove" and "2 cloves" share a shopping line.
const units = new Map(Object.entries({
  g: 'gram grams', kg: 'kilogram kilograms', ml: 'millilitre millilitres milliliter milliliters', l: 'litre litres liter liters',
  tsp: 'teaspoon teaspoons', tbsp: 'tablespoon tablespoons', oz: 'ounce ounces', lb: 'lbs pound pounds', cups: 'cup', cloves: 'clove',
  slices: 'slice', cans: 'can', tins: 'tin', packs: 'pack', heads: 'head', sprigs: 'sprig', bunch: 'bunches', pinch: 'pinches', handful: 'handfuls',
}).flatMap(([unit, spellings]) => [unit, ...spellings.split(' ')].map(spelling => [spelling, unit] as const)))
const fractions: Record<string, number> = { '¼': 0.25, '⅓': 1 / 3, '½': 0.5, '⅔': 2 / 3, '¾': 0.75 }

/** Reads "1,250", "12,5" and "650 kcal" the way people type them. */
export function number(text: string) {
  const [, digits] = /^([\d.,]+)\s*(?:kcal|cal|g|min)?$/i.exec(text.trim()) ?? []
  const value = digits ? Number(/^[1-9]\d{0,2}(,\d{3})+$/.test(digits) ? digits.replaceAll(',', '') : digits.replace(',', '.')) : NaN
  return Number.isFinite(value) && value >= 0 ? value : undefined
}

function amount(text: string) {
  const [, whole, fraction, ones, top, bottom] = /^(\d*(?:[.,]\d+)?)\s*([¼⅓½⅔¾])?$|^(?:(\d+)\s+)?(\d+)\/(\d+)$/.exec(text) ?? []
  if (bottom) return Number(bottom) ? Number(ones ?? 0) + Number(top) / Number(bottom) : undefined
  return (number(whole ?? '') ?? 0) + (fractions[fraction] ?? 0) || undefined
}

export function ingredientLine({ name, amount, unit, notes }: Ingredient) {
  return [amount !== undefined && amountText(amount, unit), name].filter(Boolean).join(' ') + (notes ? ', ' + notes : '')
}

/** Lines without one clear amount, such as "2-3 carrots", "2% milk" or "7up", stay as typed. */
export function ingredient(line: string, known: (string | undefined)[] = []): Ingredient {
  const [, quantity, gap, rest] = /^(\d+\s+\d+\/\d+|[\d.,/]*\s?[¼⅓½⅔¾]|[\d.,/]+)(\s*)(.+)$/.exec(line) ?? []
  const [first = '', ...words] = (rest ?? '').split(/\s+/)
  const short = first.replace(/\.$/, '')
  const unit = words.length ? known.includes(short) ? short : units.get(short.toLowerCase()) : undefined
  const clear = quantity && (unit || gap) && !/^(?:[-–%×]|x\b|[a-z]*\/)/i.test(rest)
  const value = clear ? amount(/^(kg|l)$/.test(unit ?? '') ? quantity.trim().replace(',', '.') : quantity.trim()) : undefined
  const [name, ...notes] = (!value ? line : unit ? words.join(' ') : rest).split(/,\s+/)
  if (!name) return { name: line }
  return { name, ...(value && { amount: value }), ...(value && unit && { unit }), ...(notes.length && { notes: notes.join(', ') }) }
}

const lines = (text: string) => text.split(/\r?\n/).map(line => line.trim().replace(/^[-•*]\s+/, '')).filter(Boolean)

/** One ingredient per line. Untouched lines keep their original fields, and a known name keeps its aisle. */
export function parseIngredients(text: string, previous: Ingredient[] = []): Ingredient[] {
  const original = new Map(previous.map(item => [ingredientLine(item), item]))
  const aisles = new Map(previous.map(item => [item.name.toLowerCase(), item.aisle]))
  return lines(text).map(line => {
    const kept = original.get(line)
    if (kept) return kept
    const item = ingredient(line, previous.map(item => item.unit))
    const aisle = aisles.get(item.name.toLowerCase())
    return aisle ? { ...item, aisle } : item
  })
}

const count = '(\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d*(?:[.,]\\d+)?[¼⅓½⅔¾]|\\d+(?:[.,]\\d+)?)'
const duration = new RegExp(count + '\\s*(s|secs?|seconds?|m|mins?|minutes?|h|hrs?|hours?)\\b(?:\\s*(?:and\\s+)?(\\d+)\\s*(s|secs?|seconds?|m|mins?|minutes?)\\b)?', 'i')
const inSeconds = (count = '', unit = '') => (amount(count) ?? 0) * (/^s/i.test(unit) ? 1 : /^m/i.test(unit) ? 60 : 3600)
const written = /\s*\((\d+)\s*(s|min|h)\)$/
export function timer(text: string) {
  const [, exact, size] = written.exec(text) ?? []
  if (exact) return inSeconds(exact, size) || undefined
  const [, first, unit, second, smaller] = duration.exec(text) ?? []
  return Math.round(inSeconds(first, unit) + (second ? inSeconds(second, smaller) : 0)) || undefined
}

/** "8:30", "0830" and "8.30" all mean 08:30. */
export function clockTime(text: string) {
  const [, hours, minutes] = /^(\d{1,2})[:.]?(\d\d)$/.exec(text.trim()) ?? []
  return hours && Number(hours) < 24 && Number(minutes) < 60 ? hours.padStart(2, '0') + ':' + minutes : undefined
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
    const text = line.replace(/^\d+[.)]\s+/, '').replace(written, '') || line
    return { text, ...(timerSeconds && { timerSeconds }) }
  })
}

const words = (text: string) => text.toLowerCase().split(/[\s.,;:!?()/-]+/).map(word => word.replace(/s$/, ''))
  .filter(word => word.length > 2 && word !== 'and' && word !== 'the')

/** Ingredients a step mentions, so their amounts can sit next to it. */
export function mentioned(text: string, ingredients: Ingredient[]) {
  const said = new Set(words(text))
  const named = ingredients.filter(({ name }) => words(name).some(word => said.has(word)))
  // "Fry the chicken" means the chicken, not the chicken stock.
  const exact = new Set(named.map(({ name }) => words(name)).filter(name => name.every(word => said.has(word))).flat())
  return named.filter(({ name }) => {
    const matched = words(name).filter(word => said.has(word))
    return matched.length === words(name).length || matched.some(word => !exact.has(word))
  })
}

const labels = { kcal: '\u00a0kcal', proteinG: '\u00a0g protein', carbsG: '\u00a0g carbs', fatG: '\u00a0g fat' }
export function nutritionText(values: Nutrition = {}) {
  return nutrients.filter(key => values[key] !== undefined).map(key => values[key]!.toLocaleString('en') + labels[key]).join(' · ')
}
