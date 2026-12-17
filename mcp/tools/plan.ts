import { z } from 'zod'
import { monday } from '../../shared/dates.ts'
import type { Exercise, FitnessRecord } from '../../shared/types.ts'

const positive = z.int().positive()
const repRange = z.array(positive).length(2).transform(([min, max]): [number, number] => [min, max])
const exercise = z.strictObject({
  name: z.string().min(1),
  sets: positive,
  reps: z.union([positive, repRange]),
  restSec: z.int().nonnegative().optional(),
  rir: z.int().nonnegative().optional(),
  superset: z.string().optional(),
  notes: z.string().optional(),
})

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
  // v1 exercises have no required ID. Match unchanged names before in-place renames.
  const available = new Set(previous)
  const matched = next.map(item => {
    const original = previous.find(old => available.has(old) && old.name === item.name)
    if (original) available.delete(original)
    return original
  })
  return next.map((item, index) => {
    const original = matched[index] ?? (available.has(previous[index]) ? previous[index] : undefined)
    if (!original) return item
    const { restSec, rir, superset, notes, ...retained } = original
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
    if (current) {
      if (change.exercises) change.exercises = mergeExercises(current.exercises ?? [], change.exercises)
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
