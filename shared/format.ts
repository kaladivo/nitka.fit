import { monday, shift } from './dates'
import { byMealTime, dayFood, ingredientText, nutrients, total } from './food'
import { readNote } from './note'
import type {
  Activity, Exercise, FitnessRecord, FoodEntry, LoggedSet, Meal, Measurement, Note, Nutrition, Plan, Recipe, Session,
} from './types'

const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0
const weekday = (date: string) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(date).getUTCDay()]
const status = (s: Session) => s.status === 'in_progress' ? 'in progress' : s.status
const join = (...parts: (string | undefined | false)[]) => parts.filter(Boolean).join(' · ')
const none = 'No records available.'

function escape(text: string) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/[\\\x60*_[\]|~#]/g, '\\$&')
    .replace(/^([ \t]*)([-+=])/gm, '$1\\$2')
    .replace(/^([ \t]*\d+)([.)])(?=\s)/gm, '$1\\$2')
}

const inline = (text: string) => escape(text.replace(/[\r\n\u2028\u2029]+/g, ' '))
const label = (name: string) => inline(name.charAt(0).toUpperCase() + name.slice(1))
const id = (value: string) => '(' + inline(value) + ')'

export function duration(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  if (!rest) return minutes + ' min'
  return (minutes ? minutes + ' min ' : '') + rest + ' s'
}

function activityTarget(item: Activity) {
  return join(label(item.activity) + ' ' + id(item.id), item.title && inline(item.title),
    item.targetMinutes !== undefined && item.targetMinutes + ' min target',
    item.targetKm !== undefined && item.targetKm + ' km target')
}

function prescription(exercise: Exercise) {
  const { name, sets, reps, restSec, rir, superset, notes } = exercise
  return join(inline(name), sets + ' × ' + (Array.isArray(reps) ? reps.join('–') : reps) + ' reps',
    restSec !== undefined && 'rest ' + restSec + ' s', rir !== undefined && 'RIR ' + rir,
    superset && 'superset ' + inline(superset), exercise.exerciseId && 'exercise ' + id(exercise.exerciseId),
    notes && inline(notes))
}

function byDay(plan: Plan) {
  return [...plan.activities].sort((a, b) => compare(a.date, b.date))
}

function weekTitle(plan: Plan) {
  return '## Week of ' + plan.weekStart + ' ' + id(plan.id)
}

export function formatPlan(plan: Plan): string {
  const lines = [weekTitle(plan)]
  if (plan.title) lines.push(inline(plan.title))
  if (plan.focus) lines.push('Focus · ' + inline(plan.focus))
  if (plan.notes) lines.push(inline(plan.notes))
  let day = ''
  for (const item of byDay(plan)) {
    if (item.date !== day) {
      day = item.date
      lines.push('', '### ' + weekday(day) + ' ' + day)
    }
    lines.push('- ' + join(activityTarget(item), item.notes && inline(item.notes)))
    for (const exercise of item.exercises ?? []) lines.push('  - ' + prescription(exercise))
  }
  if (!plan.activities.length) lines.push('No planned activities.')
  return lines.join('\n')
}

function setResults(sets: LoggedSet[]) {
  const groups: LoggedSet[][] = []
  for (const set of sets) {
    const group = groups.at(-1)
    const previous = group?.[0]
    if (previous && previous.kg === set.kg && previous.kgPerHand === set.kgPerHand &&
        !!previous.isWarmup === !!set.isWarmup) group.push(set)
    else groups.push([set])
  }
  return groups.map(group => {
    const { kg, kgPerHand, isWarmup } = group[0]
    const load = kg !== undefined ? kg + ' kg' : kgPerHand !== undefined ? kgPerHand + ' kg per hand' : ''
    const reps = group.map(s => s.reps).join('/')
    return join(isWarmup && 'warm-up', load ? load + ' × ' + reps : reps + ' reps',
      group.some(s => s.rir !== undefined) && 'RIR ' + group.map(s => s.rir ?? '–').join('/'),
      group.some(s => s.id) && 'sets ' + group.map(s => s.id ? id(s.id) : '–').join('/'))
  }).join(' · ')
}

export function formatSession(session: Session): string {
  const { activity, startedAt, durationSeconds, distanceKm, avgHr, rpe, plannedActivityId, notes } = session
  const lines: string[] = []
  if (startedAt && session.status !== 'skipped') {
    const date = startedAt.slice(0, 10)
    lines.push('## ' + weekday(date) + ' ' + date, '')
  }
  lines.push('### ' + join(label(activity) + ' ' + id(session.id), status(session),
    startedAt?.slice(11, 16), durationSeconds !== undefined && duration(durationSeconds),
    distanceKm !== undefined && distanceKm + ' km', avgHr !== undefined && 'avg ' + avgHr + ' bpm',
    rpe !== undefined && 'RPE ' + rpe))
  if (plannedActivityId) lines.push('- Planned ' + id(plannedActivityId) + ' · target unavailable')
  for (const exercise of session.exercises ?? []) {
    lines.push('- ' + join(inline(exercise.name), setResults(exercise.sets),
      exercise.exerciseId && 'exercise ' + id(exercise.exerciseId), exercise.notes && inline(exercise.notes)))
  }
  if (notes) lines.push('- ' + inline(notes))
  return lines.join('\n')
}

export function formatMeasurement(reading: Measurement): string {
  const { metric, measuredAt, value, unit, notes } = reading
  return '## ' + label(metric) + '\n\n- ' + join(measuredAt.slice(0, 10) + ' ' + measuredAt.slice(11, 16),
    value + ' ' + inline(unit) + ' ' + id(reading.id), notes && inline(notes))
}

const units = { kcal: ' kcal', proteinG: ' g protein', carbsG: ' g carbs', fatG: ' g fat' }
const nutrition = (values: Nutrition) => join(...nutrients.map(key => values[key] !== undefined && values[key] + units[key]))

export function formatRecipe(recipe: Recipe): string {
  const { name, servings, minutes, ingredients, steps, perServing = {}, notes } = recipe
  const lines = ['## ' + inline(name) + ' ' + id(recipe.id), '',
    '- ' + join(servings + (servings === 1 ? ' serving' : ' servings'), minutes !== undefined && minutes + ' min')]
  if (nutrition(perServing)) lines.push('- Per serving · ' + nutrition(perServing))
  if (notes) lines.push('- ' + inline(notes))
  lines.push('', '### Ingredients')
  for (const item of ingredients) lines.push('- ' + join(inline(item.name), inline(ingredientText(item)),
    item.aisle && 'aisle ' + inline(item.aisle), item.notes && inline(item.notes)))
  lines.push('', '### Steps')
  steps.forEach((step, i) => lines.push((i + 1) + '. ' + join(inline(step.text),
    step.timerSeconds !== undefined && 'timer ' + duration(step.timerSeconds))))
  return lines.join('\n')
}

function foodTotals(entries: FoodEntry[]) {
  if (!entries.length) return 'nothing logged'
  const known = nutrients.map(key => ({ key, ...total(entries, key) })).filter(t => t.known)
  return join(entries.length + (entries.length === 1 ? ' entry' : ' entries'), ...known.map(t =>
    t.sum + units[t.key] + (t.known < t.entries ? ' (partial, ' + t.known + ' of ' + t.entries + ')' : '')),
    !known.some(t => t.key === 'kcal') && 'calories unknown')
}

export function formatFood(entry: FoodEntry): string {
  return '- ' + join(entry.eatenAt.slice(11, 16), inline(entry.name) + ' ' + id(entry.id),
    entry.kcal === undefined && 'calories unknown', nutrition(entry),
    entry.plannedMealId && 'planned ' + id(entry.plannedMealId), entry.notes && inline(entry.notes))
}

function mealLine(meal: Meal, food: FoodEntry[]) {
  const eaten = food.filter(f => f.plannedMealId === meal.id)
  return '- ' + join(meal.slot && label(meal.slot), inline(meal.name) + ' ' + id(meal.id),
    meal.recipeId && 'recipe ' + id(meal.recipeId),
    meal.servings === 0 ? 'leftovers' : meal.servings !== undefined && 'cook ' + meal.servings,
    eaten.length ? 'logged ' + eaten.map(f => id(f.id)).join(', ') : meal.proposed ? 'proposed' : 'planned',
    meal.notes && inline(meal.notes))
}

/** One section per day with planned or logged food. */
export function formatMeals(record: FitnessRecord, from: string, to: string): string {
  const meals = record.meals.filter(m => m.date >= from && m.date <= to).sort(byMealTime)
  const days = new Set([...meals.map(m => m.date), ...record.food.map(f => f.eatenAt.slice(0, 10))])
  return [...days].filter(d => d >= from && d <= to).sort().map(date => {
    const food = dayFood(record, date)
    return ['### ' + weekday(date) + ' ' + date, ...meals.filter(m => m.date === date).map(m => mealLine(m, record.food)),
      'Eaten · ' + foodTotals(food), ...food.map(formatFood)].join('\n')
  }).join('\n\n')
}

function foodContext(record: FitnessRecord, date: string) {
  const { meals, food, recipes, shopping } = record
  if (!meals.length && !food.length && !recipes.length && !shopping.length) return ''
  const week = monday(date)
  const planned = meals.filter(m => monday(m.date) === week).sort(byMealTime)
  const logged = new Set(food.map(f => f.eatenAt.slice(0, 10)).filter(d => d > shift(date, -7) && d <= date))
  return ['## Food', ...planned.map(m => mealLine(m, food).replace('- ', '- ' + weekday(m.date) + ' ' + Number(m.date.slice(-2)) + ' · ')),
    '- Eaten today · ' + foodTotals(dayFood(record, date)),
    '- Logged on ' + logged.size + ' of the last 7 days · ' + recipes.length + (recipes.length === 1 ? ' recipe' : ' recipes') + ' saved',
  ].join('\n')
}

function document(text: string, heading: string) {
  const body = text.trim().replace(new RegExp('^# +' + heading + '[ \\t]*(?:\\r?\\n|$)', 'i'), '').trim()
  return body ? escape(body).split(/\r\n?|\n/).map(line => '> ' + line).join('\n') : none
}

function excerpt(note: Note) {
  let parsed
  try {
    parsed = readNote(note)
  } catch {
    return '- ' + note.date + ' ' + id(note.id) + ' · note unavailable (invalid metadata)'
  }
  const text = parsed.body.trim()
  const heading = join(note.date, parsed.author && inline(parsed.author)) + ' ' + id(note.id)
  const body = text.length > 500 ? text.slice(0, 500) + ' … (remainder omitted)' : text
  return '- ' + heading + '\n  > ' + escape(body).replace(/\r\n?|\n/g, '\n  > ')
}

function recentNotes(notes: Note[], date: string) {
  const sorted = notes.filter(n => n.date <= date)
    .sort((a, b) => compare(b.date, a.date) || compare(a.id, b.id))
  const lines = sorted.slice(0, 5).map(excerpt)
  const omitted = sorted.length - lines.length
  if (omitted) lines.push('- ' + omitted + (omitted === 1 ? ' older note omitted' : ' older notes omitted'))
  return lines.join('\n') || none
}

function currentWeek(record: FitnessRecord, week: string) {
  const plan = record.plans.find(p => p.weekStart === week)
  if (!plan) return '## Week of ' + week + '\n' + none
  const lines = [weekTitle(plan)]
  const links = new Map<string, Session[]>()
  for (const session of record.sessions) {
    const key = session.plannedActivityId
    if (!key) continue
    const list = links.get(key) ?? []
    list.push(session)
    links.set(key, list)
  }
  for (const item of byDay(plan)) {
    const linked = links.get(item.id) ?? []
    linked.sort((a, b) => compare(a.startedAt ?? '', b.startedAt ?? '') || compare(a.id, b.id))
    const result = linked.map(s => status(s) + ' ' + id(s.id)).join(', ') || 'planned'
    lines.push('- ' + join(weekday(item.date) + ' ' + Number(item.date.slice(-2)), activityTarget(item), result))
    for (const exercise of item.exercises ?? []) lines.push('  - Target · ' + prescription(exercise))
  }
  if (!plan.activities.length) lines.push('No planned activities.')
  return lines.join('\n')
}

function summary(activity: string, sessions: Session[]) {
  const completed = sessions.filter(s => s.status === 'completed')
  const active = sessions.filter(s => s.status === 'in_progress').length
  const skipped = sessions.length - completed.length - active
  function total(metric: (s: Session) => number | undefined, display: (value: number) => string) {
    const values = completed.map(metric).filter(value => value !== undefined)
    if (!values.length) return
    const sum = values.reduce((a, b) => a + b, 0)
    return display(sum) + (values.length < completed.length ? ' (partial)' : '')
  }
  return '- ' + join(label(activity), completed.length > 0 && completed.length + ' completed',
    total(s => s.exercises?.reduce((count, e) => count + e.sets.filter(set => !set.isWarmup).length, 0),
      n => n + (n === 1 ? ' working set' : ' working sets')),
    total(s => s.durationSeconds, duration), total(s => s.distanceKm, n => n + ' km'),
    active > 0 && active + ' in progress', skipped > 0 && skipped + ' skipped')
}

function history(record: FitnessRecord, from: string, through: string) {
  const planned = new Map(record.plans.flatMap(p => p.activities.map(a => [a.id, a.date] as const)))
  const unavailable: string[] = []
  const dated = record.sessions.flatMap(session => {
    const target = session.plannedActivityId && planned.get(session.plannedActivityId)
    const date = session.status === 'skipped' ? target : session.startedAt?.slice(0, 10)
    if (date && (date < from || date > through)) return []
    if (session.plannedActivityId && !target) {
      unavailable.push('- ' + join(label(session.activity) + ' ' + id(session.id), status(session),
        'planned activity ' + id(session.plannedActivityId) + ' unavailable', !date && 'date unknown'))
    }
    return date ? [{ date, session }] : []
  })
  dated.sort((a, b) => compare(a.date, b.date) || compare(a.session.startedAt ?? '', b.session.startedAt ?? '') ||
    compare(a.session.id, b.session.id))
  const weeks = new Map<string, Map<string, Session[]>>()
  for (const { date, session } of dated) {
    const week = monday(date)
    const groups = weeks.get(week) ?? new Map<string, Session[]>()
    const sessions = groups.get(session.activity) ?? []
    sessions.push(session)
    groups.set(session.activity, sessions)
    weeks.set(week, groups)
  }
  const lines: string[] = []
  for (const [week, groups] of weeks) {
    lines.push('### Week of ' + week)
    for (const [activity, sessions] of groups) lines.push(summary(activity, sessions))
  }
  if (unavailable.length) lines.push('### Partial coverage', ...unavailable.sort())
  return lines.join('\n') || none
}

export function measurementOrder(a: Measurement, b: Measurement) {
  return Date.parse(a.measuredAt) - Date.parse(b.measuredAt) || compare(a.id, b.id)
}

export function latestMeasurements(readings: Measurement[], date?: string) {
  const groups = new Map<string, Measurement>()
  for (const reading of readings) {
    if (date && reading.measuredAt.slice(0, 10) > date) continue
    const key = JSON.stringify([reading.metric, reading.unit])
    const previous = groups.get(key)
    if (!previous || measurementOrder(reading, previous) > 0) groups.set(key, reading)
  }
  return [...groups.values()].sort(measurementOrder)
}

function latest(readings: Measurement[], date: string) {
  return latestMeasurements(readings, date).map(r => '- ' + join(label(r.metric), r.value + ' ' + inline(r.unit),
    r.measuredAt.slice(0, 10) + ' ' + id(r.id))).join('\n') || none
}

export function getFitnessContext(record: FitnessRecord, date: string): string {
  const from = shift(date, -27)
  return [
    '# Fitness context · ' + date,
    '## Profile\n' + document(record.profile, 'Profile'),
    '## Goals\n' + document(record.goals, 'Goals'),
    '## Recent notes\n' + recentNotes(record.notes, date),
    currentWeek(record, monday(date)),
    foodContext(record, date),
    '## Recent history · ' + from + ' through ' + date + '\n' + history(record, from, date),
    '## Latest measurements\n' + latest(record.measurements, date),
  ].filter(Boolean).join('\n\n')
}
