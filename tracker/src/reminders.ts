import type { Activity, FitnessRecord } from '../../shared/types'
import { monday, shift } from '../../shared/dates'
import { nameOf, target, type Entry, ymd } from './record'
import { running } from './live/model'

export type Reminder = { kind: 'reminder'; action: string; account: string; target: ReminderTarget | null }
export type ReminderTarget = { date?: string; activity?: string; session?: string }
export type ReminderSettings = { planned: boolean; paused: boolean; minute: number; denied: boolean; lockScreen: boolean }
export interface ReminderDevice {
  reminderSettings(): Promise<ReminderSettings>
  setReminders(name: 'planned' | 'paused' | 'minute', value: number): Promise<ReminderSettings>
  syncReminders(account: string | null, snapshot: string): Promise<void>
  pausedWorkout(account: string, session: string): Promise<void>
  reminderTarget(account: string, token: string): Promise<ReminderTarget | null>
}

export function reminderSnapshot(record: FitnessRecord, today = ymd()) {
  const end = shift(today, 14)
  const linked = new Set(record.sessions.map(s => s.plannedActivityId))
  const days = new Map<string, Activity[]>()
  for (const { activities } of record.plans) {
    for (const a of activities) {
      if (a.date < today || a.date >= end || linked.has(a.id)) continue
      const group = days.get(a.date) ?? []
      group.push(a)
      days.set(a.date, group)
    }
  }
  return {
    days: Array.from(days, ([date, group]) => ({
      date, ids: group.map(a => a.id).sort(),
      title: (group.length > 1 ? group.length + ' activities planned' : nameOf(group[0])).slice(0, 60),
      body: (group.length > 1 ? group.map(nameOf).join(' · ') : target(group[0]) || 'Planned for today').slice(0, 100),
    })),
    ongoing: record.sessions.filter(s => s.status === 'in_progress').map(s => ({ id: s.id, paused: !running(s) })),
  }
}

export function unchangedPlan(record: FitnessRecord, activity: Activity, destination?: string) {
  const relevant = (r: FitnessRecord) => r.plans.filter(p =>
    p.weekStart === monday(activity.date) || destination && p.weekStart === monday(destination))
  return (current: FitnessRecord) => !current.sessions.some(s => s.plannedActivityId === activity.id) &&
    JSON.stringify(relevant(record)) === JSON.stringify(relevant(current))
}

export function reminderDestination(all: Entry[], target: ReminderTarget | null, action: string, today = ymd()) {
  if (target?.session) {
    const entry = all.find(e => e.session?.id === target.session)
    if (!entry?.session || entry.session.status !== 'in_progress' || running(entry.session)) return
    return { entry, action: action === 'nitka.resume' ? 'resume' : action === 'nitka.finish' ? 'finish' : 'live' } as const
  }
  if (!target || target.date !== today) return
  const items = all.filter(e => !e.session && e.activity.date === today)
  if (!target.activity) return items.length > 1 ? { action: 'plan' } as const : undefined
  if (items.length !== 1 || items[0].activity.id !== target.activity) return
  return { entry: items[0], action: action === 'nitka.start' ? 'start' : action === 'nitka.move' ? 'move' : 'preview' } as const
}
