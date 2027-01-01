import { z } from 'zod'
import { elapsedMs, type TimerState } from '../../shared/elapsed.ts'
import { byId, resolveExercise } from '../../shared/exercises.ts'
import type { FitnessRecord, LoggedSet, Session } from '../../shared/types.ts'
import {
  afterSet, exerciseName as normalized, isWorking, pendingSets, sessionExercises, trackByTime, withoutLoads, type WorkoutEdits,
} from '../../shared/workout.ts'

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
  reps: z.int().nonnegative().optional(),
  durationSeconds: z.int().positive().optional(),
  kg: z.number().nonnegative().optional(),
  kgPerHand: z.number().nonnegative().optional(),
  rir: z.int().nonnegative().optional(),
  isWarmup: z.boolean().optional(),
  isDrop: z.boolean().optional(),
  completedAt: z.iso.datetime({ offset: true }).optional(),
}).refine(s => s.reps !== undefined || s.durationSeconds !== undefined, 'Provide reps, or durationSeconds for a timed set.')
  .refine(s => !s.isWarmup || !s.isDrop, 'A set cannot be both a warm-up and a drop set.')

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
  nitkaLive?: TimerState & WorkoutEdits & { hold?: { slot: string; start: number } }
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

// Results without a slot belong to the first occurrence of a name.
const isFirst = (slot: string) => JSON.parse(slot)[1] === 0

function currentExercises(record: FitnessRecord, session: LiveSession) {
  const planned = plannedActivity(record, session.plannedActivityId)
  return sessionExercises(planned?.exercises, session.nitkaLive).filter(exercise => !exercise.removed).map(exercise => {
    const { slot } = exercise
    let current = exercise.name
    let exerciseId = exercise.exerciseId
    const logged: LoggedSet[] = []
    for (const result of session.exercises ?? []) {
      const replaces = typeof result.replaces === 'string' && result.replaces
      const matches = normalized(current) === normalized(replaces || result.name)
      if (result.nitkaSlot ? result.nitkaSlot !== slot : !isFirst(slot) || !matches) continue
      logged.push(...result.sets)
      if (replaces) current = result.name
      if (replaces || result.exerciseId) exerciseId = result.exerciseId
    }
    return { ...exercise, current, exerciseId, logged, pending: pendingSets(exercise, logged, session.nitkaLive?.queue?.[slot]) }
  })
}

// Keeps the tracker's upcoming rows in step with a set logged here. The slot's rows are read before the set is added.
function useUpRow(session: LiveSession, item: ReturnType<typeof currentExercises>[number] | undefined, set: LoggedSet) {
  const queue = session.nitkaLive?.queue
  if (item && queue?.[item.slot]) {
    queue[item.slot] = { done: [...item.logged, set].filter(isWorking).length, sets: afterSet(item.pending, set).pending }
  }
}

function exerciseSlot(exercises: ReturnType<typeof currentExercises>, session: LiveSession, name: string) {
  let firstSlot: string | undefined
  for (const { slot, superset, current, exerciseId, pending } of exercises) {
    if (normalized(current) !== normalized(name)) continue
    if (isFirst(slot)) firstSlot ??= slot
    if (pending.some(isWorking)) return { slot, firstSlot, exerciseId, superset: superset || undefined }
  }
  const previous = session.exercises?.findLast(item => normalized(item.name) === normalized(name))
  return { slot: undefined, firstSlot, exerciseId: previous?.exerciseId, superset: previous?.superset }
}

const comparedFields = ['reps', 'durationSeconds', 'kg', 'kgPerHand', 'rir', 'isWarmup', 'isDrop'] as const

export function logSet(record: FitnessRecord, input: z.infer<typeof set>) {
  const { sessionId, exercise, exerciseId: suppliedId, setId, reps = 1, ...rest } = input
  const result = { reps, ...rest }
  const session = getSession(record, sessionId)
  const exercises = session.exercises ??= []
  for (const entry of exercises) {
    const logged = entry.sets.find(s => s.id === setId)
    if (!logged) continue
    if (normalized(entry.name) !== normalized(exercise) || (suppliedId && suppliedId !== entry.exerciseId) ||
        comparedFields.some(field => logged[field] !== result[field]) ||
        (result.completedAt && result.completedAt !== logged.completedAt)) throw new Error('Set ID already in use.')
    return setId
  }
  if (session.status !== 'in_progress') throw new Error('Only ongoing sessions can log sets.')
  const logged = { id: setId, ...result }
  const current = currentExercises(record, session)
  // A drop stays with the working set it continues, even if that set finished its slot.
  const continued = result.isDrop && exercises.findLast(item => normalized(item.name) === normalized(exercise) &&
    (!suppliedId || suppliedId === item.exerciseId) && item.sets.some(isWorking))
  if (continued) {
    useUpRow(session, current.find(item => continued.nitkaSlot ? item.slot === continued.nitkaSlot
      : isFirst(item.slot) && normalized(item.current) === normalized(exercise)), logged)
    continued.sets.push(logged)
    return setId
  }
  const { slot, firstSlot, exerciseId: currentId, superset } = exerciseSlot(current, session, exercise)
  if (suppliedId && currentId && suppliedId !== currentId) throw new Error('Exercise ID conflicts with the current exercise.')
  if (suppliedId && !currentId && !byId(suppliedId)) throw new Error('Unknown exercise ID. Use searchExercises or omit the ID.')
  const exerciseId = suppliedId ?? currentId
  useUpRow(session, current.find(item => item.slot === slot), logged)
  const last = exercises.at(-1)
  if (last && normalized(last.name) === normalized(exercise) && (!slot || (last.nitkaSlot ?? firstSlot) === slot) &&
      last.exerciseId === exerciseId && (last.superset ?? superset) === superset) {
    last.sets.push(logged)
  } else {
    exercises.push({
      name: exercise, ...(exerciseId && { exerciseId }), ...(superset && { superset }), sets: [logged],
      ...(slot && { nitkaSlot: slot }),
    })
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
  const current = currentExercises(record, session)
  const { slot, superset } = exerciseSlot(current, session, from)
  if (!slot && (session.plannedActivityId || !exercises.some(item => normalized(item.name) === normalized(from)))) {
    throw new Error('No remaining sets for this exercise. Use its current name.')
  }
  exercises.push({
    name: to, ...(toExerciseId && { exerciseId: toExerciseId }), ...(superset && { superset }), replaces: from, sets: [],
    ...(slot && { nitkaSlot: slot }), ...(swapId && { nitkaSwapId: swapId }),
  })
  const item = current.find(item => item.slot === slot)
  const movement = resolveExercise(to, toExerciseId)
  if (item) {
    const live = session.nitkaLive
    const switched = !!movement && !!movement.timed !== !!item.durationSeconds
    if (switched) {
      const changes = { ...live?.changes, [item.slot]: { ...live?.changes?.[item.slot], ...trackByTime(item, !!movement.timed) } }
      session.nitkaLive = { ...live, changes }
    }
    if (live?.queue?.[item.slot]) {
      const sets = withoutLoads(item.pending)
      live.queue[item.slot] = { done: item.logged.filter(isWorking).length,
        sets: switched ? sets.map(({ reps, durationSeconds, ...set }) => set) : sets }
    }
    delete session.nitkaLive?.changes?.[item.slot]?.perHand
    if (live?.hold?.slot === item.slot) delete session.nitkaLive!.hold
  }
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
