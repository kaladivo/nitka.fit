import { activities, reviewWindow, summarize, type AlertState, type PlanEdit, type PlanSummary } from '../../shared/planChanges'
import type { Connection, Plan } from '../../shared/types'
import { dateText } from './record'

export function differences(before?: PlanSummary, after?: PlanSummary) {
  if (!before) return after ? ['Added · ' + dateText(after.date)] : []
  if (!after) return ['Removed · ' + dateText(before.date)]
  const lines: string[] = []
  function compare(a: string, b: string) {
    if (a !== b) lines.push((a || 'None') + ' → ' + (b || 'None'))
  }
  if (before.date !== after.date) compare(dateText(before.date), dateText(after.date))
  compare(before.title, after.title)
  compare(before.target, after.target)
  for (let i = 0; i < Math.max(before.exercises.length, after.exercises.length); i++) {
    const old = before.exercises[i]
    const next = after.exercises[i]
    if (!old || !next) lines.push(old ? 'Removed ' + old : 'Added ' + next)
    else if (old !== next) {
      const prefix = old.split(' · ')[0] + ' · '
      compare(old, next.startsWith(prefix) ? next.slice(prefix.length) : next)
    }
  }
  return lines
}

export function planReview(plans: Plan[], edits: PlanEdit[], connections: Connection[], state: AlertState) {
  const cutoff = Math.max(state.since, Date.now() - reviewWindow)
  const read = new Set(state.read)
  const items = activities(plans)
  const grouped = new Map<string, PlanEdit[]>()
  for (const edit of edits.sort((a, b) => a.at - b.at)) {
    if (edit.at < cutoff || read.has(edit.event)) continue
    const list = grouped.get(edit.activityId) ?? []
    list.push(edit)
    grouped.set(edit.activityId, list)
  }
  return [...grouped].flatMap(([id, list]) => {
    const item = items.get(id)
    if (list[list.length - 1].removed ? item : !item) return []
    const before = list[0].before
    const lines = differences(before, item && summarize(item))
    if (!lines.length) return []
    const actors = new Set(list.map(e => connections.find(c => c.id === e.actor)?.name ?? 'Assistant'))
    return [{ id, title: item?.title || item?.activity || before?.title || 'Activity', lines,
      actor: [...actors].join(', '), events: list.map(e => e.event), removed: !item }]
  })
}

export type Review = ReturnType<typeof planReview>
