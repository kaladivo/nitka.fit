import { exerciseKey, library, type ExerciseRef, resolveExercise, type Movement } from '../../../shared/exercises'
import type { FitnessRecord, Session } from '../../../shared/types'
import type { LiveSession } from '../live/model'

export type { ExerciseRef } from '../../../shared/exercises'

export function alternatives({ name, exerciseId }: ExerciseRef) {
  const current = resolveExercise(name, exerciseId)
  if (!current) return []
  const overlap = (item: Movement) => item.secondary.filter(group => current.secondary.includes(group)).length
  return library.filter(item => item.id !== current.id && item.primary.includes(current.primary[0]))
    .sort((a, b) => Number(!!b.video) - Number(!!a.video) || overlap(b) - overlap(a)).slice(0, 3)
}

export function exerciseSets(session: Session, target: ExerciseRef) {
  const id = exerciseKey(target)
  return (session.exercises ?? []).flatMap(ex => exerciseKey(ex) === id ? ex.sets : [])
}

export function exerciseHistory(sessions: Session[], target: ExerciseRef) {
  return sessions.flatMap(session => {
    if (session.status !== 'completed') return []
    const sets = exerciseSets(session, target)
    const note = session.exercises?.findLast(ex => ex.notes && exerciseKey(ex) === exerciseKey(target))?.notes
    return sets.length ? [{ id: session.id, startedAt: session.startedAt!, sets, note }] : []
  }).sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))
}

export function linkExercise(record: FitnessRecord, target: ExerciseRef, exerciseId: string | undefined,
  { activityId, sessionId }: { activityId?: string; sessionId?: string }): FitnessRecord {
  const name = target.name.trim().toLowerCase()
  const matches = (row: ExerciseRef) => row.name.trim().toLowerCase() === name
  const activity = record.plans.flatMap(plan => plan.activities).find(item => item.id === activityId)
  const session: LiveSession | undefined = record.sessions.find(item => item.id === sessionId)
  const planned = [...activity?.exercises ?? [], ...session?.nitkaLive?.added ?? []]
  const ids = (rows: ExerciseRef[]) => new Set(rows.filter(matches).map(row => row.exerciseId))
  const plannedIds = ids(planned)
  const loggedIds = ids(session?.exercises ?? [])
  if (!plannedIds.has(target.exerciseId) && !loggedIds.has(target.exerciseId)) return record
  const ambiguous = plannedIds.size > 1 || loggedIds.size > 1

  function link<T extends ExerciseRef>(row: T) {
    if (!matches(row) || (ambiguous && row.exerciseId !== target.exerciseId)) return row
    const next = { ...row, exerciseId }
    if (!exerciseId) delete next.exerciseId
    return next
  }

  return {
    ...record,
    plans: record.plans.map(plan => {
      if (!plan.activities.some(activity => activity.id === activityId)) return plan
      return { ...plan, activities: plan.activities.map(activity => activity.id === activityId
        ? { ...activity, exercises: activity.exercises?.map(link) } : activity) }
    }),
    sessions: record.sessions.map((session: LiveSession) => {
      if (session.id !== sessionId) return session
      const next = { ...session, exercises: session.exercises?.map(link) }
      if (session.nitkaLive?.added) next.nitkaLive = { ...session.nitkaLive, added: session.nitkaLive.added.map(link) }
      return next
    }),
  }
}
