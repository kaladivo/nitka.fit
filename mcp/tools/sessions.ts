import { z } from 'zod'
import { elapsedMs, type TimerState } from '../../shared/elapsed.ts'
import { byId } from '../../shared/exercises.ts'
import type { Exercise, FitnessRecord, Session } from '../../shared/types.ts'

const id = z.string().min(1)
export const start = z.strictObject({
  id,
  plannedActivityId: id.optional(),
  activity: id.optional(),
  startedAt: z.iso.datetime({ offset: true }),
  notes: z.string().optional(),
})

export const skip = z.strictObject({ id, plannedActivityId: id, notes: z.string().optional() })

export const set = z.strictObject({
  sessionId: id,
  exercise: id,
  exerciseId: id.optional(),
  setId: id,
  reps: z.int().nonnegative(),
  kg: z.number().nonnegative().optional(),
  kgPerHand: z.number().nonnegative().optional(),
  rir: z.int().nonnegative().optional(),
  isWarmup: z.boolean().optional(),
})

export const swap = z.strictObject({ sessionId: id, from: id, to: id, toExerciseId: id.optional(), swapId: id.optional() })

export const finish = z.strictObject({
  sessionId: id,
  durationSeconds: z.int().nonnegative().optional(),
  distanceKm: z.number().nonnegative().optional(),
  avgHr: z.int().positive().optional(),
  rpe: z.number().min(0).max(10).optional(),
  notes: z.string().optional(),
})

function plannedActivity(record: FitnessRecord, id?: string) {
  return record.plans.flatMap(p => p.activities).find(a => a.id === id)
}

type Result = NonNullable<Session['exercises']>[number] & {
  nitkaSlot?: string
  nitkaSwapId?: string
  replaces?: string
}

type LiveSession = Omit<Session, 'exercises'> & {
  exercises?: Result[]
  nitkaLive?: TimerState & { added?: Exercise[] }
}

function getSession(record: FitnessRecord, id: string): LiveSession {
  const session = record.sessions.find(s => s.id === id)
  if (!session) throw new Error('Unknown session ID.')
  return session
}

export function createSession(record: FitnessRecord, input: z.infer<typeof start> | z.infer<typeof skip>) {
  const { id, plannedActivityId } = input
  const planned = plannedActivity(record, plannedActivityId)
  if (plannedActivityId && !planned) throw new Error('Unknown planned activity ID.')
  const activity = 'startedAt' in input ? input.activity ?? planned?.activity : planned?.activity
  if (!activity) throw new Error('Provide activity for a spontaneous session.')
  const existing = record.sessions.find(s => s.id === id)
  if (existing) {
    const matches = 'startedAt' in input
      ? existing.status !== 'skipped' && existing.startedAt === input.startedAt &&
        (!input.activity || existing.activity === input.activity)
      : existing.status === 'skipped'
    if (!matches || existing.plannedActivityId !== plannedActivityId) throw new Error('Session ID already in use.')
    return id
  }
  const linked = plannedActivityId && record.sessions.find(s => s.plannedActivityId === plannedActivityId)
  if (linked) throw new Error(`This activity already has session ${linked.id}. Use its ID.`)
  record.sessions.push({
    version: 1, ...input, activity, status: 'startedAt' in input ? 'in_progress' : 'skipped',
  })
  return id
}

const normalized = (name: string) => name.trim().toLowerCase()

// The tracker identifies repeated exercise names by their zero-based occurrence.
function exerciseSlot(record: FitnessRecord, session: LiveSession, name: string) {
  const planned = plannedActivity(record, session.plannedActivityId)
  const exercises = [...planned?.exercises ?? [], ...session.nitkaLive?.added ?? []]
  const seen = new Map<string, number>()
  let firstSlot: string | undefined
  for (const exercise of exercises) {
    const key = normalized(exercise.name)
    const index = seen.get(key) ?? 0
    seen.set(key, index + 1)
    const slot = JSON.stringify([key, index])
    let current = exercise.name
    let exerciseId = exercise.exerciseId
    let done = 0
    for (const result of session.exercises ?? []) {
      const replaces = typeof result.replaces === 'string' && result.replaces
      const matches = normalized(current) === normalized(replaces || result.name)
      if (result.nitkaSlot ? result.nitkaSlot !== slot : index !== 0 || !matches) continue
      done += result.sets.filter(s => !s.isWarmup).length
      if (replaces) current = result.name
      if (replaces || result.exerciseId) exerciseId = result.exerciseId
    }
    if (normalized(current) !== normalized(name)) continue
    firstSlot ??= slot
    if (done < exercise.sets) return { slot, firstSlot, exerciseId }
  }
  const previous = session.exercises?.findLast(item => normalized(item.name) === normalized(name))
  return { slot: undefined, firstSlot, exerciseId: previous?.exerciseId }
}

export function logSet(record: FitnessRecord, input: z.infer<typeof set>) {
  const { sessionId, exercise, exerciseId: suppliedId, setId, ...result } = input
  const session = getSession(record, sessionId)
  const exercises = session.exercises ??= []
  for (const entry of exercises) {
    const logged = entry.sets.find(s => s.id === setId)
    if (!logged) continue
    if (normalized(entry.name) !== normalized(exercise) || (suppliedId && suppliedId !== entry.exerciseId) ||
        logged.reps !== result.reps || logged.kg !== result.kg ||
        logged.kgPerHand !== result.kgPerHand || logged.rir !== result.rir ||
        logged.isWarmup !== result.isWarmup) throw new Error('Set ID already in use.')
    return setId
  }
  if (session.status !== 'in_progress') throw new Error('Only ongoing sessions can log sets.')
  const { slot, firstSlot, exerciseId: currentId } = exerciseSlot(record, session, exercise)
  if (suppliedId && currentId && suppliedId !== currentId) throw new Error('Exercise ID conflicts with the current exercise.')
  if (suppliedId && !currentId && !byId(suppliedId)) throw new Error('Unknown exercise ID. Use searchExercises or omit the ID.')
  const exerciseId = suppliedId ?? currentId
  const last = exercises.at(-1)
  const logged = { id: setId, ...result }
  if (last && normalized(last.name) === normalized(exercise) && (!slot || (last.nitkaSlot ?? firstSlot) === slot) &&
      last.exerciseId === exerciseId) {
    last.sets.push(logged)
  } else {
    exercises.push({ name: exercise, ...(exerciseId && { exerciseId }), sets: [logged], ...(slot && { nitkaSlot: slot }) })
  }
  return setId
}

export function swapExercise(record: FitnessRecord, { sessionId, from, to, toExerciseId, swapId }: z.infer<typeof swap>) {
  const session = getSession(record, sessionId)
  if (normalized(from) === normalized(to)) throw new Error('Provide a different replacement exercise.')
  const exercises = session.exercises ??= []
  for (const item of exercises) {
    if (item.nitkaSwapId !== swapId || typeof item.replaces !== 'string') continue
    if (normalized(item.name) === normalized(to) && normalized(item.replaces) === normalized(from)) {
      if (toExerciseId && toExerciseId !== item.exerciseId) throw new Error('Replacement exercise ID changed on retry.')
      return sessionId
    }
    if (swapId) throw new Error('Swap ID already in use.')
  }
  if (session.status !== 'in_progress') throw new Error('Only ongoing sessions can swap exercises.')
  if (toExerciseId && !byId(toExerciseId)) throw new Error('Unknown exercise ID. Use searchExercises or omit the ID.')
  const { slot } = exerciseSlot(record, session, from)
  if (!slot && (session.plannedActivityId || !exercises.some(item => normalized(item.name) === normalized(from)))) {
    throw new Error('No remaining sets for this exercise. Use its current name.')
  }
  exercises.push({
    name: to, ...(toExerciseId && { exerciseId: toExerciseId }), replaces: from, sets: [],
    ...(slot && { nitkaSlot: slot }), ...(swapId && { nitkaSwapId: swapId }),
  })
  return sessionId
}

export function finishSession(record: FitnessRecord, { sessionId, ...results }: z.infer<typeof finish>) {
  const session = getSession(record, sessionId)
  if (session.status === 'skipped') throw new Error('Cannot finish a skipped session.')
  if (session.status === 'in_progress' && session.nitkaLive?.since !== undefined && results.durationSeconds === undefined) {
    session.durationSeconds = Math.floor(elapsedMs(session, Date.now()) / 1000)
  }
  delete session.nitkaLive
  Object.assign(session, results)
  session.status = 'completed'
  return sessionId
}
