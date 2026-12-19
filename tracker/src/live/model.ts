import { exerciseHistory, exerciseSets, type ExerciseRef } from '../exercises/library'
import { elapsedMs, type TimerState } from '../../../shared/elapsed'
import type { Activity, Exercise, LoggedSet, Session } from '../../../shared/types'

type Result = NonNullable<Session['exercises']>[number] & { nitkaSlot?: string; nitkaSwapId?: string; replaces?: string }
type LiveState = TimerState & {
  restStart?: number
  restEnd?: number
  added?: Exercise[]
  quickSet?: { id: string; slot: string }
  selected?: { slot: string; done?: number; extraAt?: number }
}

export type LiveSession = Omit<Session, 'exercises'> & { nitkaLive?: LiveState; exercises?: Result[] }
export type SetEntry = { exercise: number; index: number; set: LoggedSet }
export type Step = Exercise & { slot: string; planned: string; done: number; lastWorkingIndex: number; logged: SetEntry[] }

export function running(session: LiveSession) {
  return session.nitkaLive?.since !== null
}

export function seconds(session: LiveSession, now: number) {
  return Math.floor(elapsedMs(session, now) / 1000)
}

export function update(session: LiveSession, changes: Partial<Session>, state: LiveState = {}, now = Date.now()): LiveSession {
  const elapsed = elapsedMs(session, now)
  const next: LiveSession = { ...session, durationSeconds: Math.floor(elapsed / 1000), ...changes }
  if (next.status === 'completed') {
    delete next.nitkaLive
    if (next.exercises) next.exercises = completedExercises(next.exercises)
  } else {
    next.nitkaLive = { ...session.nitkaLive, since: running(session) ? now : null, remainderMs: elapsed % 1000, ...state }
  }
  return next
}

export function toggleTimer(session: LiveSession, now = Date.now()) {
  return update(session, {}, { since: running(session) ? null : now }, now)
}

export function clock(total: number) {
  const pad = (n: number) => String(Math.floor(n)).padStart(2, '0')
  const hours = Math.floor(total / 3600)
  return (hours ? hours + ':' : '') + pad(total % 3600 / 60) + ':' + pad(total % 60)
}

const key = (name: string) => name.trim().toLowerCase()
const working = (set: LoggedSet) => !set.isWarmup

function completedExercises(exercises: Result[]) {
  // Both MCP and the tracker can log other slots between a swap and its first set.
  const pending = new Map<string, Result>()
  const logged: Result[] = []
  for (const { nitkaSlot, ...result } of exercises) {
    if (!nitkaSlot) {
      logged.push(result)
      continue
    }
    const swap = pending.get(nitkaSlot)
    pending.delete(nitkaSlot)
    if (swap) result.replaces = swap.replaces
    if (result.replaces && key(result.name) === key(result.replaces)) {
      delete result.replaces
      delete result.nitkaSwapId
    }
    if (result.sets.length || result.notes) {
      logged.push(swap && key(swap.name) === key(result.name) ? { ...swap, ...result } : result)
    } else if (result.replaces) {
      pending.set(nitkaSlot, result)
    }
  }
  return logged
}

export function isStrength(activity: Activity, session: LiveSession) {
  return !!activity.exercises?.length || !!session.exercises?.length || !!session.nitkaLive?.added?.length
    || /^(strength|lifting|gym)$/i.test(activity.activity)
}

export function steps(activity: Activity, session: LiveSession): Step[] {
  const list = [...activity.exercises ?? [], ...session.nitkaLive?.added ?? []]
  const seen = new Map<string, number>()
  return list.map(exercise => {
    const name = key(exercise.name)
    const index = seen.get(name) ?? 0
    seen.set(name, index + 1)
    // Catalog IDs identify movements. The same movement can occupy several slots.
    const slot = JSON.stringify([name, index])
    let current = exercise.name
    let exerciseId = exercise.exerciseId
    const logged: SetEntry[] = []
    let done = 0
    let lastWorkingIndex = -1
    for (const [i, result] of (session.exercises ?? []).entries()) {
      const { nitkaSlot, replaces } = result
      const matches = key(current) === key(replaces || result.name)
      if (nitkaSlot ? nitkaSlot !== slot : index !== 0 || !matches) continue
      for (const [index, set] of result.sets.entries()) {
        logged.push({ exercise: i, index, set })
        if (working(set)) {
          done++
          lastWorkingIndex = i
        }
      }
      if (replaces) current = result.name
      if (replaces || result.exerciseId) exerciseId = result.exerciseId
    }
    return { ...exercise, planned: exercise.name, name: current, exerciseId, slot, done, lastWorkingIndex, logged }
  })
}

function selection(step: Step) {
  return step.done >= step.sets ? { slot: step.slot, extraAt: step.done } : { slot: step.slot, done: step.done }
}

export function selectStep(session: LiveSession, step: Step): LiveSession {
  return { ...session, nitkaLive: { ...session.nitkaLive, selected: selection(step) } }
}

export function exerciseGroups<T extends Exercise>(list: T[]) {
  const groups: T[][] = []
  const supersets = new Map<string, T[]>()
  for (const item of list) {
    const group = item.superset && supersets.get(item.superset)
    if (group) group.push(item)
    else {
      const row = [item]
      groups.push(row)
      if (item.superset) supersets.set(item.superset, row)
    }
  }
  return groups
}

function firstPending(list: Step[]) {
  for (const group of exerciseGroups(list)) {
    const pending = group.filter(step => step.done < step.sets)
    if (pending.length) return pending.reduce((next, step) => step.done < next.done ? step : next)
  }
}

function rotate(list: Step[], step: Step) {
  const group = list.filter(item => item.superset === step.superset)
  const index = group.findIndex(item => item.slot === step.slot)
  return firstPending([...group.slice(index + 1), ...group.slice(0, index), step])
}

export function nextStep(list: Step[], session?: LiveSession) {
  const selected = session?.nitkaLive?.selected
  if (!selected) return firstPending(list)
  const chosen = list.find(item => item.slot === selected.slot)
  const baseline = selected.done ?? selected.extraAt
  if (chosen?.superset && baseline !== undefined && chosen.done > baseline) {
    let latest = chosen
    for (const item of list) {
      if (item.superset === chosen.superset && item.lastWorkingIndex > latest.lastWorkingIndex) latest = item
    }
    return rotate(list, latest) ?? firstPending(list)
  }
  if (chosen && (chosen.done < chosen.sets || selected.extraAt === chosen.done)) return chosen
  return firstPending(list)
}

function selectionAfterSet(list: Step[], step: Step, set: LoggedSet) {
  if (set.isWarmup) return selection(step)
  const updated = { ...step, done: step.done + 1 }
  if (!step.superset) return updated.done < updated.sets ? selection(updated) : undefined
  const next = rotate(list, updated)
  return next && selection(next)
}

export function swap(session: LiveSession, step: Step, name: string, exerciseId?: string) {
  const replacement: Result = { name, exerciseId, replaces: step.name, nitkaSlot: step.slot, sets: [] }
  return update(session, { exercises: [...session.exercises ?? [], replacement] }, { selected: selection(step) })
}

export function prescription(step: Step, rest = true) {
  return [
    (Array.isArray(step.reps) ? step.reps.join('–') : step.reps) + ' reps',
    step.rir != null && step.rir + ' RIR',
    rest && (step.restSec === 0 ? 'No rest' : clock(step.restSec ?? 90) + ' rest'),
  ].filter(Boolean).join(' · ')
}

export function roundRest(list: Step[], step: Step) {
  // Use the planned closer even when the lifter changes the order.
  const last = step.superset && step.done < step.sets
    ? list.findLast(item => item.superset === step.superset && item.sets > step.done)
    : step
  return last?.restSec ?? 90
}

export function logSet(session: LiveSession, list: Step[], step: Step, set: LoggedSet, now = Date.now()) {
  const exercises: Result[] = [...session.exercises ?? []]
  if (set.id && exercises.some(result => result.sets.some(logged => logged.id === set.id))) return session
  const last = exercises.at(-1)
  const firstSlot = list.find(item => item.name === step.name)?.slot
  if (last?.name === step.name && last.exerciseId === step.exerciseId && (last.nitkaSlot ?? firstSlot) === step.slot) {
    exercises[exercises.length - 1] = { ...last, sets: [...last.sets, set] }
  } else {
    exercises.push({ name: step.name, exerciseId: step.exerciseId, nitkaSlot: step.slot, sets: [set] })
  }
  const inRound = step.superset && list.some(other => other.superset === step.superset && other.slot !== step.slot
    && other.done < other.sets && other.done <= step.done)
  const rest = set.isWarmup || inRound ? 0 : roundRest(list, step)
  const restStart = seconds(session, now)
  const selected = set.isWarmup || (session.nitkaLive?.selected && nextStep(list, session)?.slot === step.slot)
    ? selectionAfterSet(list, step, set) : undefined
  return update(session, { exercises }, { restStart, restEnd: restStart + rest, selected, quickSet: undefined }, now)
}

export function editSet(activity: Activity, session: LiveSession, item: { exercise: number; index: number }, values?: LoggedSet, now = Date.now()) {
  const exercises = [...session.exercises ?? []]
  const exercise = exercises[item.exercise]
  const sets = [...exercise.sets]
  if (values) {
    const { kg, kgPerHand, reps, isWarmup, rir, ...other } = sets[item.index]
    sets[item.index] = { ...other, ...values }
  } else sets.splice(item.index, 1)
  exercises[item.exercise] = { ...exercise, sets }
  if (session.status === 'completed') return { ...session, exercises }
  const removedLast = !values && item.exercise === exercises.length - 1 && item.index === sets.length
  const next = update(session, { exercises }, { quickSet: undefined, restEnd: removedLast ? 0 : session.nitkaLive?.restEnd }, now)
  const selected = next.nitkaLive?.selected
  if (!selected) return next
  const chosen = steps(activity, next).find(step => step.slot === selected.slot)
  return chosen && chosen.done < (selected.done ?? selected.extraAt ?? 0) ? selectStep(next, chosen) : next
}

export function previousSets(sessions: Session[], target: ExerciseRef) {
  for (const entry of exerciseHistory(sessions, target)) {
    const sets = entry.sets.filter(working)
    if (sets.length) return sets
  }
  return []
}

export function setsFor(session: Session, target: ExerciseRef) {
  return exerciseSets(session, target).filter(working)
}

export function suggestedSet(step: Step, previous: LoggedSet[], recent: LoggedSet[], index = step.done): LoggedSet {
  const reference = previous[recent.length + index - step.done] ?? recent.at(-1) ?? previous.at(-1)
  const target = Array.isArray(step.reps) ? step.reps[0] : step.reps
  return { reps: reference?.reps ?? target, kg: reference?.kg, kgPerHand: reference?.kgPerHand }
}

export function numeric(text: string, integer = false) {
  const value = Number(text.trim().replace(',', '.'))
  if (integer) return /^\d+$/.test(text.trim()) && Number.isSafeInteger(value) ? value : NaN
  return /^\d+(?:[.,]\d*)?$/.test(text.trim()) && Number.isFinite(value) ? value : NaN
}
