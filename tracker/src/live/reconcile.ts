import type { FitnessRecord, ProfileStore } from '../../../shared/types'
import { entries, upsert } from '../record'
import type { Workout } from './activity'
import { update } from './model'

export type PendingWorkout = { revision: string; base: string; projection: { current: string } }

export function workoutGuard(previous: FitnessRecord, next: FitnessRecord) {
  const changed = previous.sessions.filter(s => s.status === 'in_progress' && !next.sessions.includes(s))
  if (!changed.length) return
  return (current: FitnessRecord) => changed.every(s =>
    JSON.stringify(current.sessions.find(item => item.id === s.id)) === JSON.stringify(s))
}

export function reconcile(record: FitnessRecord, pending: PendingWorkout) {
  const base: Workout = JSON.parse(pending.base)
  const { session }: Workout = JSON.parse(pending.projection.current)
  const remote = entries(record).find(entry => entry.session?.id === session.id)
  if (record.sessions.some(item => item.id === pending.revision) ||
    JSON.stringify(remote?.session) === JSON.stringify(session)) return 'saved'
  if (JSON.stringify(remote?.activity) !== JSON.stringify(base.activity) ||
    JSON.stringify(remote?.session) !== JSON.stringify(base.session)) return 'conflict'
  return { ...record, sessions: upsert(record.sessions, session) }
}

export function keepCopy(record: FitnessRecord, pending: PendingWorkout): FitnessRecord {
  const { session }: Workout = JSON.parse(pending.projection.current)
  const copy = update(session, {
    id: pending.revision, plannedActivityId: undefined, status: 'completed',
    notes: [session.notes, 'Recovered from Live Activity'].filter(Boolean).join('\n'),
  }, {}, session.nitkaLive?.since ?? 0)
  return { ...record, sessions: upsert(record.sessions, copy) }
}

export async function commitPending(store: Pick<ProfileStore, 'snapshot' | 'save'>, pending: PendingWorkout) {
  const record = store.snapshot()
  const next = reconcile(record, pending)
  if (typeof next === 'string') return next
  try {
    await store.save(next, record, latest => typeof reconcile(latest, pending) !== 'string')
    return 'saved'
  } catch (error) {
    const current = reconcile(store.snapshot(), pending)
    if (typeof current === 'string') return current
    throw error
  }
}
