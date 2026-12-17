import { monday, shift } from '../../shared/dates'
import type { Activity, FitnessRecord, LoggedSet, Plan, Session } from '../../shared/types'

const pad = (n: number) => String(Math.abs(n)).padStart(2, '0')
export const ymd = (d = new Date()) => [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-')
export const day = (date: string) => new Date(date + 'T12:00:00')
export function timestamp(now = new Date()) {
  const offset = -now.getTimezoneOffset()
  return ymd(now) + 'T' + [now.getHours(), now.getMinutes(), now.getSeconds()].map(pad).join(':') +
    (offset >= 0 ? '+' : '-') + pad(Math.trunc(offset / 60)) + ':' + pad(offset % 60)
}
export function dateText(date: string, options: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }) {
  return day(date).toLocaleDateString('en-GB', options)
}

export const id = () => crypto.randomUUID()
export function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  return list.some(x => x.id === item.id)
    ? list.map(x => x.id === item.id ? item : x)
    : [...list, item]
}
export function schedule(plans: Plan[], activity: Activity, count = 1, interval = 1) {
  const next = new Map(plans.map(plan => [plan.weekStart, plan]))
  const week = monday(activity.date)
  for (const plan of plans) {
    if (plan.weekStart !== week && plan.activities.some(a => a.id === activity.id)) {
      next.set(plan.weekStart, { ...plan, activities: plan.activities.filter(a => a.id !== activity.id) })
    }
  }
  for (let i = 0; i < count; i++) {
    const item = i ? { ...activity, date: shift(activity.date, i * interval), id: id() } : activity
    const weekStart = monday(item.date)
    const plan = next.get(weekStart) ?? { version: 1, weekStart, id: id(), activities: [] }
    next.set(weekStart, { ...plan, activities: upsert(plan.activities, item) })
  }
  return [...next.values()]
}

export function nameOf(activity: Activity) {
  return activity.title || activity.activity[0].toUpperCase() + activity.activity.slice(1)
}
export function target(activity: Activity) {
  const exercises = activity.exercises ?? []
  const sets = exercises.reduce((total, ex) => total + ex.sets, 0)
  return [
    exercises.length && (exercises.length === 1 ? exercises[0].name : exercises.length + ' exercises'),
    sets && sets + (sets === 1 ? ' set' : ' sets'),
    activity.targetKm && activity.targetKm + ' km',
    activity.targetMinutes && activity.targetMinutes + ' min',
  ].filter(Boolean).join(' · ')
}
export function duration(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  return [minutes && minutes + ' min', (seconds % 60 || !minutes) && seconds % 60 + ' s'].filter(Boolean).join(' ')
}
export function actual(session: Session) {
  const sets = session.exercises?.reduce((total, ex) => total + ex.sets.length, 0)
  return [
    sets && sets + (sets === 1 ? ' set' : ' sets'),
    session.distanceKm !== undefined && session.distanceKm + ' km',
    session.durationSeconds !== undefined && duration(session.durationSeconds),
  ].filter(Boolean).join(' · ')
}
export function setText(set: LoggedSet) {
  const load = set.kg !== undefined ? set.kg + ' kg' : set.kgPerHand !== undefined ? set.kgPerHand + ' kg per hand' : ''
  return [
    set.isWarmup && 'Warm-up',
    set.reps + (set.reps === 1 ? ' rep' : ' reps') + (load && ' × ' + load),
    set.rir !== undefined && set.rir + ' RIR',
  ].filter(Boolean).join(' · ')
}

export type Entry = { activity: Activity; session?: Session; date: string }
export function entries(record: FitnessRecord): Entry[] {
  const activities = record.plans.flatMap(plan => plan.activities)
  const planned = new Map(activities.map(a => [a.id, a]))
  const linked = new Set(record.sessions.map(s => s.plannedActivityId))
  const pending = activities.filter(a => !linked.has(a.id)).map(activity => ({ activity, date: activity.date }))
  const logged = record.sessions.map(session => {
    const plan = session.plannedActivityId && planned.get(session.plannedActivityId)
    const date = session.startedAt?.slice(0, 10) || (plan && plan.date) || ymd()
    const activity = plan || { activity: session.activity, date, id: session.id }
    return { activity, session, date }
  })
  return [...pending, ...logged]
}
