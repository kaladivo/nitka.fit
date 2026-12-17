import { z } from 'zod'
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
  setId: id,
  reps: z.int().nonnegative(),
  kg: z.number().nonnegative().optional(),
  kgPerHand: z.number().nonnegative().optional(),
  rir: z.int().nonnegative().optional(),
  isWarmup: z.boolean().optional(),
})

export const swap = z.strictObject({ sessionId: id, from: id, to: id })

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

type LiveSession = Session & {
  nitkaLive?: { added?: Exercise[] }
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

// The tracker identifies repeated exercise names by their zero-based occurrence.
function exerciseSlot(record: FitnessRecord, session: LiveSession, name: string) {
  const planned = plannedActivity(record, session.plannedActivityId)
  const exercises = [...planned?.exercises ?? [], ...session.nitkaLive?.added ?? []]
  const seen = new Map<string, number>()
  for (const exercise of exercises) {
    const key = exercise.name.trim().toLowerCase()
    const index = seen.get(key) ?? 0
    seen.set(key, index + 1)
    const slot = JSON.stringify([key, index])
    let current = exercise.name
    let done = 0
    for (const result of session.exercises ?? []) {
      const replaces = 'replaces' in result && typeof result.replaces === 'string' && result.replaces
      const matches = [key, current.trim().toLowerCase()].includes((replaces || result.name).trim().toLowerCase())
      if ('nitkaSlot' in result ? result.nitkaSlot !== slot : index !== 0 || !matches) continue
      done += result.sets.filter(s => !s.isWarmup).length
      if (replaces) current = result.name
    }
    if (current === name && done < exercise.sets) return slot
  }
}

export function logSet(record: FitnessRecord, input: z.infer<typeof set>) {
  const { sessionId, exercise, setId, ...result } = input
  const session = getSession(record, sessionId)
  const exercises = session.exercises ??= []
  for (const entry of exercises) {
    const logged = entry.sets.find(s => s.id === setId)
    if (!logged) continue
    if (entry.name !== exercise || logged.reps !== result.reps || logged.kg !== result.kg ||
        logged.kgPerHand !== result.kgPerHand || logged.rir !== result.rir ||
        logged.isWarmup !== result.isWarmup) throw new Error('Set ID already in use.')
    return setId
  }
  if (session.status !== 'in_progress') throw new Error('Only ongoing sessions can log sets.')
  const slot = exerciseSlot(record, session, exercise)
  const last = exercises.at(-1)
  const logged = { id: setId, ...result }
  if (last?.name === exercise && (!('nitkaSlot' in last) || last.nitkaSlot === slot)) {
    last.sets.push(logged)
  } else {
    exercises.push({ name: exercise, sets: [logged], ...(slot && { nitkaSlot: slot }) })
  }
  return setId
}

export function swapExercise(record: FitnessRecord, { sessionId, from, to }: z.infer<typeof swap>) {
  const session = getSession(record, sessionId)
  if (session.status !== 'in_progress') throw new Error('Only ongoing sessions can swap exercises.')
  if (from === to) throw new Error('Provide a different replacement exercise.')
  const exercises = session.exercises ??= []
  const lastSwap = exercises.findLast(item => 'replaces' in item)
  if (lastSwap?.name === to && 'replaces' in lastSwap && lastSwap.replaces === from) return sessionId
  const slot = exerciseSlot(record, session, from)
  if (!slot && (session.plannedActivityId || !exercises.some(item => item.name === from))) {
    throw new Error('No remaining sets for this exercise. Use its current name.')
  }
  const replacement = { name: to, replaces: from, sets: [], ...(slot && { nitkaSlot: slot }) }
  exercises.push(replacement)
  return sessionId
}

export function finishSession(record: FitnessRecord, { sessionId, ...results }: z.infer<typeof finish>) {
  const session = getSession(record, sessionId)
  if (session.status === 'skipped') throw new Error('Cannot finish a skipped session.')
  Object.assign(session, results)
  session.status = 'completed'
  return sessionId
}
