import { amountText, nutrients } from '../../../shared/food'
import type { Ingredient, Nutrition, Recipe } from '../../../shared/types'

// Each spelling maps to one stored unit, so "1 clove" and "2 cloves" share a shopping line.
const units = new Map(Object.entries({
  g: 'gram grams', kg: 'kilogram kilograms', ml: 'millilitre millilitres milliliter milliliters', l: 'litre litres liter liters',
  tsp: 'teaspoon teaspoons', tbsp: 'tablespoon tablespoons', oz: 'ounce ounces', lb: 'lbs pound pounds', cups: 'cup', cloves: 'clove',
  slices: 'slice', cans: 'can', tins: 'tin', packs: 'pack', heads: 'head', sprigs: 'sprig', bunches: 'bunch', pinches: 'pinch', handfuls: 'handful',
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

const singular = (unit: string) => unit.replace(/(?<=ch|sh|x)es$|(?<=[a-z]{2}[^s])s$/, '')

/** Reads "1 clove" where the record holds "cloves". Assistants need the stored unit, so this stays in the app. */
export const quantity = (amount: number, unit?: string) => amountText(amount, unit && amount <= 1 ? singular(unit) : unit)

export function ingredientLine({ name, amount, unit, notes }: Ingredient) {
  return [amount !== undefined && quantity(amount, unit), name].filter(Boolean).join(' ') + (notes ? ', ' + notes : '')
}

type Known = Pick<Ingredient, 'name' | 'unit'>[]
/** The spelling the record already uses, first for the same ingredient, so its lines stay together. */
function storedUnit(unit: string, name: string, known: Known) {
  const same = known.filter(item => item.unit && singular(item.unit) === singular(unit))
  const named = same.filter(item => item.name.toLowerCase() === name.toLowerCase())
  const candidates = named.length ? named : same
  return (candidates.find(item => item.unit === unit) ?? candidates[0])?.unit
}

/** Lines without one clear amount, such as "2-3 carrots", "2% milk" or "7up", stay as typed. */
export function ingredient(line: string, known: Known = []): Ingredient {
  const [, quantity, gap, rest] = /^(\d+\s+\d+\/\d+|[\d.,/]*\s?[¼⅓½⅔¾]|[\d.,/]+)(\s*)(.+)$/.exec(line) ?? []
  const [first = '', ...words] = (rest ?? '').split(/\s+/)
  const short = first.replace(/\.$/, '')
  const unit = words.length ? storedUnit(short, words.join(' ').split(/,\s+/)[0], known) ?? units.get(short.toLowerCase()) : undefined
  const clear = quantity && (unit || gap) && !/^(?:[-–%×]|(?:x|to|or)\b|[a-z]*\/)/i.test(rest)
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
    const item = ingredient(line, previous)
    const aisle = aisles.get(item.name.toLowerCase())
    return aisle ? { ...item, aisle } : item
  })
}

const count = '(\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d*(?:[.,]\\d+)?[¼⅓½⅔¾]|\\d+(?:[.,]\\d+)?)'
const span = count + '\\s*(s|secs?|seconds?|m|mins?|minutes?|h|hrs?|hours?)(?![a-z])(?:\\s*(?:and\\s+)?(\\d+)\\s*(s|secs?|seconds?|m|mins?|minutes?)(?![a-z]))?'
const duration = new RegExp(span, 'i')
const trailing = new RegExp('\\(' + span + '\\)$', 'i')
const inSeconds = (count = '', unit = '') => (amount(count) ?? 0) * (/^s/i.test(unit) ? 1 : /^m/i.test(unit) ? 60 : 3600)
/** Spells out "1h30" as "1h 30 min". */
const spaced = (step: string) => step.replace(/(\dh)(\d+)\b/gi, '$1 $2 min')
/** A time in brackets at the end of a step wins over one in its wording. */
export function timer(step: string) {
  const text = spaced(step)
  const [, first, unit, second, smaller] = trailing.exec(text) ?? duration.exec(text) ?? []
  return Math.round(inSeconds(first, unit) + (second ? inSeconds(second, smaller) : 0)) || undefined
}

const times = new RegExp('(?:\\d+\\s*(?:[-–]|to)\\s*)?' + span, 'gi')
const temperatures = /(?:\d+\s*(?:[-–]|to)\s*)?(?:\d+\s*(?:°|degrees)|\d{2,3}\s*[cf]\b)/gi
/** Whether a step states an amount, leaving aside its times and temperatures. */
export const hasAmount = (step: string) => /[\d¼⅓½⅔¾]/.test(spaced(step).replace(times, '').replace(temperatures, ''))

/** "8:30", "0830" and "8.30" all mean 08:30. */
export function clockTime(text: string) {
  const [, hours, minutes] = /^(\d{1,2})[:.]?(\d\d)$/.exec(text.trim()) ?? []
  return hours && Number(hours) < 24 && Number(minutes) < 60 ? hours.padStart(2, '0') + ':' + minutes : undefined
}

export function stepLine(step: Recipe['steps'][number]) {
  const { timerSeconds } = step
  const text = step.text.replace(/\s*\n\s*/g, ' ')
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
    const text = line.replace(/^\d+[.)]\s+/, '').replace(/\s*\(\d+\s*(s|min|h)\)$/, '') || line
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
