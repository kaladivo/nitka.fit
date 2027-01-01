import { z } from 'zod'
import { monday } from '../../shared/dates.ts'
import { duration, formatMeasurement, formatPlan, formatSession } from '../../shared/format.ts'
import type { FitnessRecord, Session } from '../../shared/types.ts'

export const dates = z.strictObject({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
}).refine(q => !q.from || !q.to || q.from <= q.to, 'from must be on or before to')

export const format = z.enum(['markdown', 'json']).optional()

export const range = dates.safeExtend({ id: z.string().min(1).optional() })

export const view = range.safeExtend({
  format,
  detail: z.enum(['summary', 'detailed', 'full']).optional(),
})

type Range = z.infer<typeof range>
type View = z.infer<typeof view>

export function inRange(date: string, q: z.infer<typeof dates>) {
  if (!date) return !q.from && !q.to
  return (!q.from || date >= q.from) && (!q.to || date <= q.to)
}

export function label(value: string) {
  return value.replace(/[\r\n]/g, ' ').replace(/[\\`*_{}[\]()<>#!|]/g, '\\$&')
}

function full(markdown: string, source: unknown, q: View) {
  if (q.detail !== 'full') return markdown
  return markdown + '\n\n```json\n' + JSON.stringify(source, null, 2) + '\n```'
}

export function byTime<T extends { id: string }>(time: (item: T) => string) {
  return (a: T, b: T) => {
    const left = time(a)
    const right = time(b)
    return left.slice(0, 10).localeCompare(right.slice(0, 10)) ||
      Date.parse(left) - Date.parse(right) || a.id.localeCompare(b.id)
  }
}

export function listNotes(record: FitnessRecord, q: Range) {
  const notes = record.notes.filter(n => (!q.id || n.id === q.id) && inRange(n.date, q))
  if (q.id) return notes[0]?.content ?? 'Note not found.'
  return notes.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id))
    .map(n => `## ${n.date} (${label(n.id)})\n\n> ${n.content.replace(/\r\n?|\n/g, '\n> ')}`).join('\n\n') || 'No matching notes.'
}

export function getPlan(record: FitnessRecord, q: View) {
  const plans = record.plans.filter(p => (!q.id || q.id === p.id) &&
    ((!q.from && !q.to) || p.activities.some(a => inRange(a.date, q))))
    .sort(byTime(p => p.weekStart))
  if (q.format === 'json') return JSON.stringify(plans)
  const linked = Map.groupBy(record.sessions.toSorted(byTime(s => s.startedAt ?? '')), s => s.plannedActivityId)
  return plans.map(plan => {
    const activities = plan.activities.filter(a => inRange(a.date, q)).sort((a, b) => a.date.localeCompare(b.date))
    if (q.detail === 'summary') {
      const counts = { completed: 0, in_progress: 0, skipped: 0, planned: 0 }
      for (const a of activities) {
        const sessions = linked.get(a.id)
        if (!sessions) counts.planned++
        else if (sessions.some(s => s.status === 'completed')) counts.completed++
        else if (sessions.some(s => s.status === 'in_progress')) counts.in_progress++
        else counts.skipped++
      }
      return `## Week of ${plan.weekStart} (${label(plan.id)})\n\n${activities.length} planned activities · ` +
        `${counts.completed} completed · ${counts.in_progress} in progress · ${counts.skipped} skipped · ${counts.planned} remaining`
    }
    const annotated = activities.map(a => {
      const status = linked.get(a.id)?.map(s => `${s.status.replace('_', ' ')} (${s.id})`).join(', ') ?? 'planned'
      return { ...a, notes: [status, a.notes].filter(Boolean).join(' · ') }
    })
    return full(formatPlan({ ...plan, activities: annotated }), { ...plan, activities }, q)
  }).join('\n\n') || 'No matching plans.'
}

function sessionSummary(sessions: Session[], date: (s: Session) => string) {
  const weeks = Map.groupBy(sessions, s => date(s) ? monday(date(s)) : 'unknown date')
  return Array.from(weeks, ([week, rows]) => {
    const groups = Map.groupBy(rows, s => s.activity)
    const result = Array.from(groups, ([activity, group]) => {
      const completed = group.filter(s => s.status === 'completed')
      const parts = [label(activity)]
      if (completed.length) {
        parts.push(completed.length + ' completed')
        const withSets = completed.filter(s => s.exercises)
        const sets = withSets.flatMap(s => s.exercises ?? []).flatMap(e => e.sets).filter(s => !s.isWarmup)
        if (withSets.length) {
          const partial = withSets.length < completed.length ? ' (partial)' : ''
          parts.push(sets.length + (sets.length === 1 ? ' working set' : ' working sets') + partial)
        }
        for (const field of ['durationSeconds', 'distanceKm'] as const) {
          const values = completed.map(s => s[field]).filter(n => n !== undefined)
          if (!values.length) continue
          const total = values.reduce((a, b) => a + b, 0)
          const amount = field === 'distanceKm' ? total + ' km' : duration(total)
          parts.push(amount + (values.length < completed.length ? ' (partial)' : ''))
        }
      }
      for (const status of ['in_progress', 'skipped'] as const) {
        const count = group.filter(s => s.status === status).length
        if (count) parts.push(count + ' ' + status.replace('_', ' '))
      }
      return '- ' + parts.join(' · ')
    })
    return '## Week of ' + week + '\n\n' + result.join('\n')
  }).join('\n\n')
}

export function getSessions(record: FitnessRecord, q: View) {
  const planned = new Map(record.plans.flatMap(plan =>
    plan.activities.map(activity => [activity.id, { plan, activity }] as const)))
  const target = (s: Session) => s.plannedActivityId ? planned.get(s.plannedActivityId) : undefined
  const time = (s: Session) => s.status === 'skipped' ? target(s)?.activity.date ?? '' : s.startedAt ?? ''
  const date = (s: Session) => time(s).slice(0, 10)
  const sessions = record.sessions.filter(s => (!q.id || s.id === q.id) && inRange(date(s), q)).sort(byTime(time))
  if (q.format === 'json') return JSON.stringify(sessions)
  if (!sessions.length) return 'No matching sessions.'
  if (q.detail === 'summary') return sessionSummary(sessions, date)
  return sessions.map(s => {
    const link = target(s)
    const exercises = s.exercises?.map(e => {
      if (!('replaces' in e) || typeof e.replaces !== 'string') return e
      return { ...e, notes: ['replaces ' + e.replaces, e.notes].filter(Boolean).join(' · ') }
    })
    let markdown = formatSession({ ...s, exercises, plannedActivityId: link ? undefined : s.plannedActivityId })
    if (link) {
      const { id, weekStart, version } = link.plan
      markdown += '\n\nPlanned target\n' + formatPlan({ id, weekStart, version, activities: [link.activity] })
    }
    return full(markdown, { session: s, plannedActivity: link?.activity }, q)
  }).join('\n\n')
}

export function getMeasurements(record: FitnessRecord, q: View & { metric?: string }) {
  const rows = record.measurements.filter(m => (!q.id || m.id === q.id) &&
    (!q.metric || m.metric === q.metric) && inRange(m.measuredAt.slice(0, 10), q)).sort(byTime(m => m.measuredAt))
  if (q.format === 'json') return JSON.stringify(rows)
  if (!rows.length) return 'No matching measurements.'
  if (q.detail === 'summary') {
    rows.sort((a, b) => Date.parse(a.measuredAt) - Date.parse(b.measuredAt) || a.id.localeCompare(b.id))
    const groups = Map.groupBy(rows, m => JSON.stringify([m.metric, m.unit]))
    return Array.from(groups.values(), group => {
      const first = group[0]
      const change = group.length > 1 ? ' → ' + group.at(-1)!.value : ''
      return `- ${label(first.metric)} · ${first.value}${change} ${label(first.unit)} · ${group.length} reading${group.length === 1 ? '' : 's'}`
    }).join('\n')
  }
  return rows.map(m => full(formatMeasurement(m), m, q)).join('\n\n')
}
