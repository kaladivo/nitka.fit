import { z } from 'zod'
import { monday } from '../../shared/dates.ts'
import { byId } from '../../shared/exercises.ts'
import type { Exercise, FitnessRecord } from '../../shared/types.ts'

const positive = z.int().positive()
const repRange = z.array(positive).length(2).transform(([min, max]): [number, number] => [min, max])
const exercise = z.strictObject({
  name: z.string().min(1),
  exerciseId: z.string().min(1).optional(),
  sets: positive,
  reps: z.union([positive, repRange]).optional(),
  durationSeconds: positive.optional(),
  kg: z.number().nonnegative().optional(),
  kgPerHand: z.number().nonnegative().optional(),
  warmupSets: z.int().nonnegative().optional(),
  restSec: z.int().nonnegative().optional(),
  rir: z.int().nonnegative().optional(),
  superset: z.string().optional(),
  notes: z.string().optional(),
}).refine(e => e.reps !== undefined || e.durationSeconds !== undefined, 'Provide reps, or durationSeconds for a timed exercise.')
  .refine(e => e.kg === undefined || e.kgPerHand === undefined, 'Provide kg or kgPerHand, never both.')
  .transform(({ reps = 1, ...rest }) => ({ ...rest, reps }))

const activity = z.strictObject({
  id: z.string().min(1),
  date: z.iso.date().optional(),
  activity: z.string().min(1).optional(),
  title: z.string().optional(),
  notes: z.string().optional(),
  targetMinutes: z.number().positive().optional(),
  targetKm: z.number().positive().optional(),
  exercises: z.array(exercise).optional(),
})

export const planPatch = z.strictObject({
  id: z.string().min(1),
  weekStart: z.iso.date().optional(),
  title: z.string().optional(),
  focus: z.string().optional(),
  notes: z.string().optional(),
  activities: z.array(activity).optional(),
  removeActivityIds: z.array(z.string().min(1)).optional(),
})

function mergeExercises(previous: Exercise[], next: Exercise[]) {
  const available = new Set(previous)
  function take(name: string, exerciseId?: string) {
    const original = previous.find(old => available.has(old) && old.name === name && (!exerciseId || old.exerciseId === exerciseId))
    if (original) available.delete(original)
    return original
  }
  // Reserve explicit links before matching duplicate names or in-place renames.
  const linked = next.map(item => item.exerciseId ? take(item.name, item.exerciseId) : undefined)
  const matched = next.map((item, index) => linked[index] ?? take(item.name))
  return next.map((item, index) => {
    if (item.exerciseId && item.exerciseId !== matched[index]?.exerciseId && !byId(item.exerciseId)) {
      throw new Error('Unknown exerciseId. Use searchExercises or omit the ID.')
    }
    const original = matched[index] ?? (available.has(previous[index]) ? previous[index] : undefined)
    if (!original) return item
    const { durationSeconds, kg, kgPerHand, warmupSets, restSec, rir, superset, notes, ...retained } = original
    if (!matched[index]) delete retained.exerciseId
    return { ...retained, ...item }
  })
}

export function updatePlan(record: FitnessRecord, patch: z.infer<typeof planPatch>) {
  const { id, weekStart, activities = [], removeActivityIds = [], ...fields } = patch
  let plan = record.plans.find(p => p.id === id)
  if (!plan) {
    if (!weekStart) throw new Error('Provide weekStart for a new plan.')
    plan = { version: 1, id, weekStart, activities: [] }
    record.plans.push(plan)
  }
  if (weekStart && weekStart !== plan.weekStart) throw new Error('Use moveActivity to move between weeks.')
  Object.assign(plan, fields)
  const ids = [...activities.map(a => a.id), ...removeActivityIds]
  if (new Set(ids).size !== ids.length) throw new Error('Specify each activity ID only once.')
  plan.activities = plan.activities.filter(a => !removeActivityIds.includes(a.id))
  for (const change of activities) {
    const current = plan.activities.find(a => a.id === change.id)
    if (change.exercises) change.exercises = mergeExercises(current?.exercises ?? [], change.exercises)
    if (current) {
      Object.assign(current, change)
    } else {
      const { date, activity } = change
      if (!date || !activity) throw new Error('New activities require date and activity.')
      plan.activities.push({ ...change, date, activity })
    }
  }
  return plan.id
}

export function moveActivity(record: FitnessRecord, activityId: string, date: string) {
  const source = record.plans.find(p => p.activities.some(a => a.id === activityId))
  if (!source) throw new Error('Unknown activity ID.')
  const index = source.activities.findIndex(a => a.id === activityId)
  const item = source.activities[index]
  item.date = date
  const weekStart = monday(date)
  if (weekStart !== source.weekStart) {
    let target = record.plans.find(p => p.weekStart === weekStart)
    if (!target) {
      target = { version: 1, id: `week-${weekStart}`, weekStart, activities: [] }
      record.plans.push(target)
    }
    source.activities.splice(index, 1)
    target.activities.push(item)
  }
  return item.id
}
