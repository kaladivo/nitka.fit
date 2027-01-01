import { monday, shift } from '../../shared/dates'
import { isMeditation } from './live/bell'
import { clock, isStrength, running } from './live/model'
import { isWorking } from '../../shared/workout'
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
export const statuses = { completed: 'Completed', skipped: 'Skipped', in_progress: 'In progress' }
export function actual(session: Session) {
  const sets = session.exercises?.reduce((total, ex) => total + ex.sets.filter(isWorking).length, 0)
  return [
    sets && sets + (sets === 1 ? ' set' : ' sets'),
    session.distanceKm !== undefined && session.distanceKm + ' km',
    session.status === 'completed' && session.durationSeconds !== undefined && duration(session.durationSeconds),
  ].filter(Boolean).join(' · ')
}
export function setText(set: LoggedSet) {
  const load = set.kg !== undefined ? set.kg + ' kg' : set.kgPerHand !== undefined ? set.kgPerHand + ' kg per hand' : ''
  const amount = set.durationSeconds ? clock(set.durationSeconds) : set.reps + (set.reps === 1 ? ' rep' : ' reps')
  return [
    set.isWarmup && 'Warm-up',
    set.isDrop && 'Drop set',
    amount + (load && ' × ' + load),
    set.rir !== undefined && set.rir + ' RIR',
  ].filter(Boolean).join(' · ')
}

type Meditation = { seconds: number; target: number; latest: Session }
export type Entry = { activity: Activity; session?: Session; date: string; meditation?: Meditation }

export function meditationProgress({ seconds, target }: Meditation) {
  return duration(seconds) + ' done · ' + (seconds < target ? duration(target - seconds) + ' left' : 'Goal reached')
}

export function planEntries(items: Entry[]) {
  return items.filter(({ meditation, session }) => !meditation || meditation.latest === session)
}

export type OngoingEntry = Entry & { session: Session }
export function ongoingSessions(items: Entry[]) {
  return items.filter((item): item is OngoingEntry => item.session?.status === 'in_progress')
    .sort((a, b) => Number(running(b.session)) - Number(running(a.session)) ||
      Date.parse(b.session.startedAt!) - Date.parse(a.session.startedAt!))
}

export function entries(record: FitnessRecord): Entry[] {
  const activities = record.plans.flatMap(plan => plan.activities)
  const linked = new Map<string | undefined, Session[]>()
  const result: Entry[] = []
  for (const session of record.sessions) {
    const key = session.plannedActivityId
    const group = linked.get(key) ?? []
    group.push(session)
    linked.set(key, group)
  }
  for (const activity of activities) {
    const group = linked.get(activity.id)
    if (!group) result.push({ activity, date: activity.date })
    const days = new Map<string, Meditation>()
    for (const session of group ?? []) {
      const date = session.status === 'skipped' ? activity.date : session.startedAt?.slice(0, 10) ?? activity.date
      const entry: Entry = { activity, session, date }
      if (activity.targetMinutes && isMeditation(activity) && !isStrength(activity, session) && session.status !== 'skipped') {
        const progress = days.get(date) ?? { seconds: 0, target: Math.round(activity.targetMinutes * 60), latest: session }
        if (session.status === 'completed') progress.seconds += session.durationSeconds ?? 0
        if (session.status === 'in_progress' || progress.latest.status !== 'in_progress' &&
            Date.parse(session.startedAt!) > Date.parse(progress.latest.startedAt!)) progress.latest = session
        days.set(date, progress)
        entry.meditation = progress
      }
      result.push(entry)
    }
    linked.delete(activity.id)
  }
  for (const group of linked.values()) {
    for (const session of group) {
      const date = session.startedAt?.slice(0, 10) ?? ymd()
      result.push({ activity: { activity: session.activity, date, id: session.id }, session, date })
    }
  }
  return result
}
