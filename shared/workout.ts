import type { Exercise, LoggedSet } from './types.ts'

type Nullable<T> = { [K in keyof T]?: T[K] | null }
// An upcoming set holds only what the lifter chose. Null clears a suggested load.
export type QueuedSet = Nullable<Pick<LoggedSet, 'reps' | 'durationSeconds' | 'kg' | 'kgPerHand'>>
  & Pick<LoggedSet, 'isWarmup' | 'isDrop' | 'rir'>
// `done` is the number of working sets logged when the queue was saved. Sets logged elsewhere since then use it up.
export type Queue = { done: number; sets: QueuedSet[] }
// Zero or an empty string clears a planned value. Superset rounds count from `joinedAt`, the working sets done when it was linked.
export type ExerciseChange = Partial<Pick<Exercise, 'restSec' | 'superset' | 'durationSeconds' | 'reps'>> & { removed?: boolean; joinedAt?: number; perHand?: boolean }

export type WorkoutEdits = {
  added?: Exercise[]
  order?: string[]
  changes?: Record<string, ExerciseChange>
  queue?: Record<string, Queue>
}

// A drop set continues the working set before it. Neither drops nor warm-ups count toward the planned sets.
export const isWorking = (set: { isWarmup?: boolean; isDrop?: boolean }) => !set.isWarmup && !set.isDrop

export const exerciseName = (name: string) => name.trim().toLowerCase()

export type SessionExercise = Exercise & Pick<ExerciseChange, 'removed' | 'joinedAt' | 'perHand'> & { slot: string }

export function sessionExercises(planned: Exercise[] = [], edits: WorkoutEdits = {}): SessionExercise[] {
  const seen = new Map<string, number>()
  const list = [...planned, ...edits.added ?? []].map(exercise => {
    const name = exerciseName(exercise.name)
    const index = seen.get(name) ?? 0
    seen.set(name, index + 1)
    // Catalog IDs identify movements. The same movement can occupy several slots.
    const slot = JSON.stringify([name, index])
    return { ...exercise, ...edits.changes?.[slot], slot }
  })
  const order = edits.order ?? []
  const position = ({ slot }: SessionExercise) => order.includes(slot) ? order.indexOf(slot) : order.length
  return list.sort((a, b) => position(a) - position(b))
}

export function pendingSets(exercise: SessionExercise, logged: LoggedSet[], queue?: Queue): QueuedSet[] {
  const done = logged.filter(isWorking).length
  if (!queue) {
    const warmups = done ? 0 : Math.max(0, (exercise.warmupSets ?? 0) - logged.filter(set => set.isWarmup).length)
    return [
      ...Array.from({ length: warmups }, () => ({ isWarmup: true })),
      ...Array.from({ length: Math.max(0, exercise.sets - done) }, () => ({})),
    ]
  }
  let used = done - queue.done
  if (used < 0) {
    // A removed set comes back only while the plan still asks for it.
    const missing = exercise.sets - done - queue.sets.filter(isWorking).length
    return [...Array.from({ length: Math.max(0, Math.min(-used, missing)) }, () => ({})), ...queue.sets]
  }
  let start = 0
  while (used > 0 && start < queue.sets.length) if (isWorking(queue.sets[start++])) used--
  return queue.sets.slice(start)
}

// Uses up the row a logged set fills. Without a position that is the first row of the same kind.
// A drop only fills the next row, since a later one belongs to a set still to come.
export function afterSet(pending: QueuedSet[], set: LoggedSet,
  position = set.isDrop ? pending[0]?.isDrop ? 0 : -1 : pending.findIndex(item => !item.isWarmup === !set.isWarmup && !item.isDrop)) {
  const working = isWorking(set)
  // Drops stay with their working set, even when a later row is logged first.
  let end = position + 1
  while (working && pending[end]?.isDrop) end++
  const before = pending.slice(0, Math.max(0, position))
  // Starting the working sets means any warm-ups before them were skipped.
  const skipped = working ? before.filter(item => item.isWarmup) : []
  return { skipped, pending: [...pending.slice(position + 1, end), ...before.filter(item => !skipped.includes(item)), ...pending.slice(end)] }
}

// The old movement's loads don't fit its replacement.
export const withoutLoads = (sets: QueuedSet[]) => sets.map(({ kg, kgPerHand, ...set }) => set)

// Switching how a set is measured drops the reps or times chosen before.
export function trackByTime(exercise: Exercise, timed: boolean): ExerciseChange {
  return timed ? { durationSeconds: 30 } : { durationSeconds: 0, ...exercise.reps === 1 && { reps: 10 } }
}
