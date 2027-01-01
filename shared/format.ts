import { monday, shift } from './dates.ts'
import { readNote } from './note.ts'
import type { Activity, Exercise, FitnessRecord, LoggedSet, Measurement, Note, Plan, Session } from './types.ts'
import { isWorking } from './workout.ts'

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

export function load({ kg, kgPerHand }: Pick<LoggedSet, 'kg' | 'kgPerHand'>) {
  return kg !== undefined ? kg + ' kg' : kgPerHand !== undefined ? kgPerHand + ' kg per hand' : ''
}

export function amount({ reps, durationSeconds }: Pick<Exercise, 'reps' | 'durationSeconds'>) {
  const count = Array.isArray(reps) ? reps.join('–') : String(reps)
  if (!durationSeconds) return count
  return (count === '1' ? '' : count + ' × ') + duration(durationSeconds)
}

export function target(exercise: Exercise) {
  const { sets, durationSeconds, warmupSets } = exercise
  return join(sets + ' × ' + amount(exercise) + (durationSeconds ? '' : ' reps'), load(exercise),
    !!warmupSets && warmupSets + (warmupSets === 1 ? ' warm-up set' : ' warm-up sets'))
}

function activityTarget(item: Activity) {
  return join(label(item.activity) + ' ' + id(item.id), item.title && inline(item.title),
    item.targetMinutes !== undefined && item.targetMinutes + ' min target',
    item.targetKm !== undefined && item.targetKm + ' km target')
}

function prescription(exercise: Exercise) {
  const { name, restSec, rir, superset, notes } = exercise
  return join(inline(name), target(exercise),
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
        !previous.isWarmup === !set.isWarmup && !previous.isDrop === !set.isDrop &&
        !previous.durationSeconds === !set.durationSeconds) group.push(set)
    else groups.push([set])
  }
  return groups.map(group => {
    const { isWarmup, isDrop, durationSeconds } = group[0]
    const weight = load(group[0])
    const amounts = group.map(amount).join('/')
    return join(isWarmup && 'warm-up', isDrop && 'drop',
      weight ? weight + ' × ' + amounts : amounts + (durationSeconds ? '' : ' reps'),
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
      exercise.superset && 'superset ' + inline(exercise.superset),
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
    total(s => s.exercises?.reduce((count, e) => count + e.sets.filter(isWorking).length, 0),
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
    '## Recent history · ' + from + ' through ' + date + '\n' + history(record, from, date),
    '## Latest measurements\n' + latest(record.measurements, date),
  ].join('\n\n')
}
