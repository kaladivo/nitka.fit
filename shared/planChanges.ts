import type { Activity, Plan } from './types.ts'

export type PlanSummary = { title: string; date: string; target: string; exercises: string[] }
export type PlanEdit = {
  event: string
  at: number
  actor: string
  activityId: string
  before?: PlanSummary
  removed: boolean
}
export type AlertState = { since: number; read: string[]; installation?: string; pendingRemoval?: string }
export const reviewWindow = 30 * 24 * 60 * 60 * 1000

export function summarize(item: Activity): PlanSummary {
  const target = [item.targetKm && item.targetKm + ' km', item.targetMinutes && item.targetMinutes + ' min']
  return {
    title: item.title || item.activity,
    date: item.date,
    target: target.filter(Boolean).join(' · '),
    exercises: (item.exercises ?? []).map(e => {
      const reps = Array.isArray(e.reps) ? e.reps.join('–') : e.reps
      return [e.name + ' · ' + e.sets + ' × ' + reps + ' reps',
        e.restSec !== undefined && e.restSec + ' s rest', e.rir !== undefined && e.rir + ' RIR'].filter(Boolean).join(' · ')
    }),
  }
}

export function activities(plans: Plan[]) {
  return new Map(plans.flatMap(p => p.activities.map(item => [item.id, item] as const)))
}

export function isPlanEdit(value: unknown): value is PlanEdit {
  if (!value || typeof value !== 'object') return false
  const { event, at, actor, activityId, before, removed } = value as Partial<PlanEdit>
  return typeof event === 'string' && typeof at === 'number' && typeof actor === 'string' &&
    typeof activityId === 'string' && typeof removed === 'boolean' &&
    (before === undefined ? !removed : !!before && typeof before.title === 'string' &&
      typeof before.date === 'string' && Number.isFinite(Date.parse(before.date)) && typeof before.target === 'string' &&
      Array.isArray(before.exercises) && before.exercises.every(s => typeof s === 'string'))
}
