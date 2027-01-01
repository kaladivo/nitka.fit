import { exerciseHistory, exerciseSets, type ExerciseRef } from '../exercises/library'
import { resolveExercise } from '../../../shared/exercises'
import { elapsedMs, type TimerState } from '../../../shared/elapsed'
import {
  afterSet, exerciseName as key, isWorking, pendingSets, sessionExercises, withoutLoads, type ExerciseChange, type QueuedSet, type SessionExercise, type WorkoutEdits,
} from '../../../shared/workout'
import type { Activity, Exercise, LoggedSet, Session } from '../../../shared/types'

type Result = NonNullable<Session['exercises']>[number] & { nitkaSlot?: string; nitkaSwapId?: string; replaces?: string }
// `set` is what the hold logs, from the queue's `row` while `left` rows are left.
type Hold = { slot: string; start: number; set: LoggedSet; row: number; left: number }
type LiveState = TimerState & WorkoutEdits & {
  restStart?: number
  restEnd?: number
  hold?: Hold
  quickSet?: { id: string; slot: string }
  skipped?: { id: string; sets: QueuedSet[] }
  selected?: { slot: string; done?: number; extraAt?: number }
}

export type LiveSession = Omit<Session, 'exercises'> & { nitkaLive?: LiveState; exercises?: Result[] }
export type SetEntry = { exercise: number; index: number; set: LoggedSet }
export type Step = SessionExercise & {
  planned: string; done: number; lastWorkingIndex: number; logged: (SetEntry & { name: string })[]; pending: QueuedSet[]
}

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

function completedExercises(exercises: Result[]) {
  // Both MCP and the tracker can log other slots between a swap and its first set.
  const pending = new Map<string, Result>()
  const logged: Result[] = []
  for (const { nitkaSlot, ...result } of exercises) {
    if (!nitkaSlot) {
      if (result.sets.length || result.notes || result.replaces) logged.push(result)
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

// Results without a slot belong to the first occurrence of a name.
const isFirst = (slot: string) => JSON.parse(slot)[1] === 0
// A set logged elsewhere brings a removed exercise back.
const isHidden = (step: Step) => !!step.removed && !step.logged.length

export function steps(activity: Activity, session: LiveSession): Step[] {
  return allSteps(activity, session).filter(step => !isHidden(step))
}

function allSteps(activity: Activity, session: LiveSession) {
  return sessionExercises(activity.exercises, session.nitkaLive).map((exercise): Step => {
    const { slot } = exercise
    let current = exercise.name
    let exerciseId = exercise.exerciseId
    const logged: Step['logged'] = []
    let done = 0
    let lastWorkingIndex = -1
    for (const [i, result] of (session.exercises ?? []).entries()) {
      const { nitkaSlot, replaces } = result
      const matches = key(current) === key(replaces || result.name)
      if (nitkaSlot ? nitkaSlot !== slot : !isFirst(slot) || !matches) continue
      for (const [index, set] of result.sets.entries()) {
        logged.push({ exercise: i, index, set, name: result.name })
        if (isWorking(set)) {
          done++
          lastWorkingIndex = i
        }
      }
      if (replaces) current = result.name
      if (replaces || result.exerciseId) exerciseId = result.exerciseId
    }
    const pending = pendingSets(exercise, logged.map(item => item.set), session.nitkaLive?.queue?.[slot])
    const sets = done + pending.filter(isWorking).length
    // The planned load belongs to the planned movement.
    const load = key(current) === key(exercise.name) ? undefined : { kg: undefined, kgPerHand: undefined }
    return { ...exercise, ...load, planned: exercise.name, name: current, exerciseId, sets, done, lastWorkingIndex, logged, pending }
  })
}

function selection(step: Step) {
  return !step.pending.length ? { slot: step.slot, extraAt: step.done } : { slot: step.slot, done: step.done }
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

export const roundOf = (step: Step) => step.done - (step.joinedAt ?? 0)
export const roundsOf = (step: Step) => step.sets - (step.joinedAt ?? 0)

// A superset alternates its warm-ups first, then its working sets.
function isBefore(a: Step, b: Step) {
  const warming = [a, b].map(step => !!step.pending[0].isWarmup)
  if (warming[0] !== warming[1]) return warming[0]
  const warmups = (step: Step) => step.logged.filter(item => item.set.isWarmup).length
  return warming[0] ? warmups(a) < warmups(b) : roundOf(a) < roundOf(b)
}

function firstPending(list: Step[]) {
  for (const group of exerciseGroups(list)) {
    const pending = group.filter(step => step.pending.length)
    if (pending.length) return pending.reduce((next, step) => isBefore(step, next) ? step : next)
  }
}

function rotate(list: Step[], step: Step) {
  const group = list.filter(item => item.superset === step.superset)
  const index = group.findIndex(item => item.slot === step.slot)
  return firstPending([...group.slice(index + 1), ...group.slice(0, index), step])
}

export function nextStep(list: Step[], session?: LiveSession) {
  const selected = session?.nitkaLive?.selected
  // A set logged elsewhere still leads straight into its drop.
  const last = session && lastSet(session)?.set
  const dropping = list.find(item => item.pending[0]?.isDrop && item.logged.at(-1)?.set === last)
  if (!selected) return dropping ?? firstPending(list)
  const chosen = list.find(item => item.slot === selected.slot)
  const baseline = selected.done ?? selected.extraAt
  if (chosen?.superset && baseline !== undefined && chosen.done > baseline) {
    if (dropping) return dropping
    let latest = chosen
    for (const item of list) {
      if (item.superset === chosen.superset && item.lastWorkingIndex > latest.lastWorkingIndex) latest = item
    }
    return rotate(list, latest) ?? firstPending(list)
  }
  if (chosen && (chosen.pending.length || selected.extraAt === chosen.done)) return chosen
  return firstPending(list)
}

function selectionAfterSet(list: Step[], updated: Step, set: LoggedSet) {
  if (updated.pending[0]?.isDrop || set.isWarmup && !updated.superset) return selection(updated)
  if (!updated.superset) return updated.pending.length ? selection(updated) : undefined
  const current = list.map(item => item.slot === updated.slot ? updated : item)
  const group = current.filter(item => item.superset === updated.superset && item.pending.length)
  // The working sets start with the first exercise you warmed up.
  const warmedUp = set.isWarmup && !group.some(item => item.pending[0].isWarmup)
  const next = warmedUp ? group.find(item => item.logged.some(other => other.set.isWarmup)) ?? updated : rotate(current, updated)
  return next && selection(next)
}

export function swap(session: LiveSession, step: Step, name: string, exerciseId?: string) {
  const replacement: Result = { name, exerciseId, replaces: step.name, nitkaSlot: step.slot, sets: [] }
  const hold = session.nitkaLive?.hold
  return update(changeExercise(session, [step.slot], { perHand: undefined }), { exercises: [...session.exercises ?? [], replacement] }, {
    ...requeue(session, step.slot, step.done, withoutLoads(step.pending)), selected: selection(step),
    hold: hold?.slot === step.slot ? undefined : hold,
  })
}

export function prescription(step: Step, rest = true) {
  return [
    step.durationSeconds ? clock(step.durationSeconds) : (Array.isArray(step.reps) ? step.reps.join('–') : step.reps) + ' reps',
    step.rir != null && step.rir + ' RIR',
    rest && (step.restSec === 0 ? 'No rest' : clock(step.restSec ?? 90) + ' rest'),
  ].filter(Boolean).join(' · ')
}

// The planned closer of this round sets its rest, even when the lifter changes the order.
export function roundRest(list: Step[], step: Step) {
  const closer = step.superset && step.done < step.sets
    ? list.findLast(item => item.superset === step.superset && roundsOf(item) > roundOf(step)) : undefined
  return (closer ?? step).restSec ?? 90
}

function queueSets(session: LiveSession, slot: string, done: number, sets: QueuedSet[]): LiveState {
  return { queue: { ...session.nitkaLive?.queue, [slot]: { done, sets } } }
}

// Without a queue the upcoming sets follow the plan, including changes made to it during the workout.
function requeue(session: LiveSession, slot: string, done: number, sets: QueuedSet[]) {
  return session.nitkaLive?.queue?.[slot] && queueSets(session, slot, done, sets)
}

export function editPending(session: LiveSession, step: Step, sets: QueuedSet[]): LiveSession {
  const hold = editHold(session.nitkaLive?.hold, step, sets)
  return { ...session, nitkaLive: { ...session.nitkaLive, ...queueSets(session, step.slot, step.done, sets), hold } }
}

// Edits to the row a hold started from also change the set it logs, unless a set logged elsewhere used up a row.
function editHold(hold: Hold | undefined, step: Step, sets: QueuedSet[]): Hold | undefined {
  if (hold?.slot !== step.slot) return hold
  if (hold.left !== step.pending.length) return { ...hold, left: -1 }
  const row = sets.length === hold.left ? hold.row : sets.indexOf(step.pending[hold.row])
  const { kg, kgPerHand, reps, durationSeconds, ...kind } = sets[row] ?? {}
  const load = kg === undefined && kgPerHand === undefined ? hold.set : { kg: kg ?? undefined, kgPerHand: kgPerHand ?? undefined }
  const { kg: _, kgPerHand: __, ...set } = hold.set
  return { ...hold, row, left: sets.length, set: { ...set, ...loadOf(load), ...durationSeconds && { durationSeconds }, ...kind } }
}

// A drop follows straight on, so it ends the rest.
export function addDrop(session: LiveSession, step: Step, now = Date.now()) {
  const pending = [{ isDrop: true }, ...step.pending]
  return update(selectStep(editPending(session, step, pending), { ...step, pending }), {}, { restEnd: 0 }, now)
}

export function changeExercise(session: LiveSession, slots: string[], change: ExerciseChange): LiveSession {
  const changes = { ...session.nitkaLive?.changes }
  const queue = session.nitkaLive?.queue && { ...session.nitkaLive.queue }
  for (const slot of slots) {
    changes[slot] = { ...changes[slot], ...change }
    // Reps chosen earlier don't fit a timed exercise, or the other way around.
    if (queue?.[slot] && change.durationSeconds !== undefined) {
      queue[slot] = { ...queue[slot], sets: queue[slot].sets.map(({ reps, durationSeconds, ...set }) => set) }
    }
  }
  // A running hold can't log reps, so changing how the sets are counted ends it.
  const live = session.nitkaLive
  const hold = change.durationSeconds !== undefined && slots.includes(live?.hold?.slot ?? '') ? undefined : live?.hold
  return { ...session, nitkaLive: { ...live, changes, queue, hold } }
}

export function logSet(session: LiveSession, list: Step[], step: Step, set: LoggedSet, now = Date.now(), position?: number) {
  const exercises: Result[] = [...session.exercises ?? []]
  if (set.id && exercises.some(result => result.sets.some(logged => logged.id === set.id))) return session
  const last = exercises.at(-1)
  const superset = step.superset || undefined
  if (last?.name === step.name && last.exerciseId === step.exerciseId && (last.superset ?? (step.joinedAt ? undefined : superset)) === superset
      && (last.nitkaSlot ? last.nitkaSlot === step.slot : isFirst(step.slot))) {
    exercises[exercises.length - 1] = { ...last, superset, sets: [...last.sets, set] }
  } else {
    exercises.push({ name: step.name, exerciseId: step.exerciseId, superset, nitkaSlot: step.slot, sets: [set] })
  }
  const working = isWorking(set)
  const { pending, skipped } = afterSet(step.pending, set, position)
  const done = step.done + Number(working)
  const logged = [...step.logged, { exercise: exercises.length - 1, index: exercises.at(-1)!.sets.length - 1, set, name: step.name }]
  const updated = { ...step, done, sets: Math.max(step.sets, done), pending, logged }
  const inRound = step.superset && list.some(other => other.superset === step.superset && other.slot !== step.slot
    && other.pending.length && roundOf(other) < roundOf(updated))
  const rest = set.isWarmup || pending[0]?.isDrop || inRound ? 0 : roundRest(list, set.isDrop ? { ...step, done: done - 1 } : step)
  const restStart = seconds(session, now)
  const explicit = set.isWarmup || set.isDrop || pending[0]?.isDrop
    || (session.nitkaLive?.selected && nextStep(list, session)?.slot === step.slot)
  return update(session, { exercises }, {
    ...requeue(session, step.slot, done, pending), restStart, restEnd: restStart + rest,
    selected: explicit ? selectionAfterSet(list, updated, set) : undefined, quickSet: undefined, hold: undefined,
    skipped: set.id && skipped.length ? { id: set.id, sets: skipped } : undefined,
  }, now)
}

export const leadIn = 5

export function startHold(session: LiveSession, step: Step, set: LoggedSet, now = Date.now()) {
  return update(session, {}, { hold: { slot: step.slot, start: seconds(session, now) + leadIn, set, row: 0, left: step.pending.length }, restEnd: 0 }, now)
}

export function heldStep(list: Step[], session: LiveSession) {
  const hold = session.nitkaLive?.hold
  return hold && list.find(step => step.slot === hold.slot)
}

export function holdSeconds(session: LiveSession, now: number) {
  const hold = session.nitkaLive?.hold
  return hold && seconds(session, now) - hold.start
}

export function stopHold(session: LiveSession, list: Step[], step: Step, set: LoggedSet, now = Date.now()) {
  const held = holdSeconds(session, now) ?? 0
  if (held < 1) return update(session, {}, { hold: undefined }, now)
  // You may be looking at another exercise. Go back to this one for its next set.
  return logSet(selectStep(session, step), list, step, { ...set, durationSeconds: held }, now)
}

export function editSet(activity: Activity, session: LiveSession, item: { exercise: number; index: number }, values?: LoggedSet, now = Date.now()) {
  const exercises = [...session.exercises ?? []]
  const exercise = exercises[item.exercise]
  const sets = [...exercise.sets]
  if (values) {
    const { kg, kgPerHand, reps, durationSeconds, isWarmup, isDrop, rir, ...other } = sets[item.index]
    // A cleared load arrives as null, which a logged set can't hold.
    sets[item.index] = { ...other, ...values, kg: undefined, kgPerHand: undefined, ...loadOf(values) }
  } else sets.splice(item.index, 1)
  exercises[item.exercise] = { ...exercise, sets }
  if (session.status === 'completed') return { ...session, exercises }
  const removedLast = !values && item.exercise === exercises.length - 1 && item.index === sets.length
  const step = steps(activity, session).find(other => other.logged.some(({ set }) => set === exercise.sets[item.index]))
  const joined = step?.logged.filter(({ set }) => isWorking(set)).slice(0, step.joinedAt).some(({ set }) => set === exercise.sets[item.index])
  // Superset rounds count from the sets done before joining, and this one no longer counts.
  const counted = step?.joinedAt && joined && !(values && isWorking(values)) ? changeExercise(session, [step.slot], { joinedAt: step.joinedAt - 1 }) : session
  const next = update(counted, { exercises }, { quickSet: undefined, restEnd: removedLast ? 0 : session.nitkaLive?.restEnd }, now)
  const selected = next.nitkaLive?.selected
  if (!selected) return next
  const chosen = steps(activity, next).find(step => step.slot === selected.slot)
  return chosen && chosen.done < (selected.done ?? selected.extraAt ?? 0) ? selectStep(next, chosen) : next
}

// Puts a logged set back at the front of the queue with its values, ready to log again.
export function reopenSet(activity: Activity, session: LiveSession, item: SetEntry, now = Date.now()) {
  const before = steps(activity, session).find(step => step.logged.some(({ set }) => set === item.set))
  const removed = editSet(activity, session, item, undefined, now)
  const after = before && steps(activity, removed).find(step => step.slot === before.slot)
  if (!after) return removed
  const { reps, durationSeconds, kg = null, kgPerHand, isWarmup, isDrop, rir } = item.set
  const load = kgPerHand == null ? { kg } : { kgPerHand }
  // After a swap the row belongs to the new movement, so the old values stay behind.
  const swapped = key(session.exercises![item.exercise].name) !== key(before.name)
  const sameMeasure = !durationSeconds === !before.durationSeconds
  const row = { ...!swapped && { ...sameMeasure && { reps, durationSeconds }, ...load, rir }, isWarmup, isDrop }
  const skipped = session.nitkaLive?.skipped?.id === item.set.id ? session.nitkaLive?.skipped?.sets ?? [] : []
  const reopened = editPending(removed, after, [...swapped ? withoutLoads(skipped) : skipped, row, ...before.pending])
  return selectStep(reopened, steps(activity, reopened).find(step => step.slot === after.slot)!)
}

export function lastSet(session: LiveSession): SetEntry | undefined {
  const exercise = session.exercises?.findLastIndex(result => result.sets.length) ?? -1
  if (exercise < 0) return
  const { sets } = session.exercises![exercise]
  return { exercise, index: sets.length - 1, set: sets[sets.length - 1] }
}

// The set the effort row asks about. Supersets have no pause between exercises, so it goes back to unrated sets of the round.
export function setToRate(list: Step[], session: LiveSession) {
  const last = lastSet(session)
  const step = list.find(item => item.logged.some(other => other.set === last?.set))
  if (!last || !step?.superset || !isWorking(last.set)) return last
  return list.filter(item => item.superset === step.superset && roundOf(item) === roundOf(step))
    .flatMap(item => item.logged.findLast(({ set }) => isWorking(set)) ?? [])
    .find(({ set }) => set.rir == null && !set.durationSeconds) ?? last
}

// Joins whole supersets, so no member is left behind alone.
export function linkSuperset(session: LiveSession, list: Step[], members: Step[]) {
  const labels = new Set(members.flatMap(step => step.superset || []))
  const joined = list.filter(step => members.some(member => member.slot === step.slot) || labels.has(step.superset ?? ''))
  // Results already logged keep their label, so a new superset needs its own.
  const used = new Set([...list, ...session.exercises ?? []].map(item => item.superset))
  const superset = [...labels][0]
    ?? Array.from({ length: used.size + 1 }, (_, i) => String.fromCharCode(65 + i)).find(letter => !used.has(letter))
  const linked = joined.map(step => ({ ...step, superset, joinedAt: step.done }))
  const next = linked.reduce((result, { slot, joinedAt }) => changeExercise(result, [slot], { superset, joinedAt }), session)
  const last = lastSet(session)?.set
  const latest = linked.find(step => step.logged.some(item => item.set === last))
  const following = latest && !latest.pending[0]?.isDrop && rotate(linked, latest)
  return following ? selectStep(next, following) : next
}

export function unlinkSuperset(session: LiveSession, list: Step[], step: Step) {
  const group = list.filter(item => item.superset === step.superset)
  return changeExercise(session, (group.length > 2 ? [step] : group).map(item => item.slot), { superset: '', joinedAt: 0 })
}

export function moveExercise(session: LiveSession, list: Step[], step: Step, by: -1 | 1): LiveSession {
  const groups = exerciseGroups(list)
  const from = groups.findIndex(group => group.some(item => item.slot === step.slot))
  const [group] = groups.splice(from, 1)
  groups.splice(from + by, 0, group)
  return { ...session, nitkaLive: { ...session.nitkaLive, order: groups.flat().map(item => item.slot) } }
}

// Keeps sets already logged. An untouched exercise leaves the workout and can be restored.
export function removeExercise(session: LiveSession, list: Step[], step: Step) {
  const hold = session.nitkaLive?.hold
  const live = { ...session, nitkaLive: { ...session.nitkaLive, hold: hold?.slot === step.slot ? undefined : hold } }
  const next = step.superset ? unlinkSuperset(live, list, step) : live
  return step.logged.length ? editPending(next, step, []) : changeExercise(next, [step.slot], { removed: true })
}

export function removedExercises(activity: Activity, session: LiveSession) {
  return allSteps(activity, session).filter(isHidden)
}

// Prefers the result that holds the note, since alternating sets spread an exercise over several results.
function noteIndex(session: LiveSession, step: Step) {
  const mine = (session.exercises ?? []).flatMap((result, i) => key(result.name) === key(step.name)
    && (result.nitkaSlot === step.slot || step.logged.some(item => item.exercise === i)) ? i : [])
  return mine.findLast(i => session.exercises![i].notes) ?? mine.at(-1) ?? -1
}

export function noteExercise(session: LiveSession, step: Step, notes: string): LiveSession {
  const exercises = [...session.exercises ?? []]
  const index = noteIndex(session, step)
  const text = notes.trim() || undefined
  if (index >= 0) exercises[index] = { ...exercises[index], notes: text }
  else if (text) exercises.push({ name: step.name, exerciseId: step.exerciseId, nitkaSlot: step.slot, sets: [], notes: text })
  return { ...session, exercises }
}

export function exerciseNote(session: LiveSession, step: Step) {
  return session.exercises?.[noteIndex(session, step)]?.notes
}

const comparable = (target: { durationSeconds?: number }) => (set: LoggedSet) =>
  isWorking(set) && !set.durationSeconds === !target.durationSeconds

export function previousSets(sessions: Session[], target: ExerciseRef & { durationSeconds?: number }) {
  for (const entry of exerciseHistory(sessions, target)) {
    const sets = entry.sets.filter(comparable(target))
    if (sets.length) return sets
  }
  return []
}

export function setsFor(session: Session, target: ExerciseRef & { durationSeconds?: number }) {
  return exerciseSets(session, target).filter(comparable(target))
}

type Load = Pick<LoggedSet, 'kg' | 'kgPerHand'>
export const sameLoad = (a?: Load, b?: Load) => a?.kg === b?.kg && a?.kgPerHand === b?.kgPerHand
const isLighter = (a: Load, b: Load) => a.kg! < b.kg! || a.kgPerHand! < b.kgPerHand!
const loadOf = ({ kg, kgPerHand }: Load): Load => kgPerHand != null ? { kgPerHand } : kg != null ? { kg } : {}

export function barFor(target: ExerciseRef) {
  const equipment = resolveExercise(target.name, target.exerciseId)?.equipment ?? []
  return equipment.includes('Barbell') ? 20 : equipment.includes('EZ curl bar') ? 10 : undefined
}

// The first warm-up you add to a barbell lift starts a two-set ramp.
export function warmupsToAdd(step: Step) {
  const sets = [...step.pending, ...step.logged.map(item => item.set)]
  return barFor(step) && !sets.some(set => set.isWarmup) ? 2 : 1
}

// A drop needs a set of the same exercise to continue.
export const canDrop = (step: Step) => !step.durationSeconds && step.logged.some(item => isWorking(item.set) && key(item.name) === key(step.name))

// A lighter load you can still put on the bar.
function scaled(load: Load, ratio: number, bar = 0): Load {
  const round = (value: number, step: number) => Math.round(value * ratio / step) * step
  return load.kgPerHand != null ? { kgPerHand: round(load.kgPerHand, 1) } : load.kg != null ? { kg: Math.max(round(load.kg, 2.5), Math.min(bar, load.kg)) } : {}
}

const ramps = [[], [[0.5, 8]], [[0.5, 8], [0.75, 4]], [[0.4, 10], [0.6, 6], [0.8, 3]]]
function ramp(load: Load, index: number, count: number, bar?: number) {
  const steps = ramps[Math.min(count, 3)]
  const [ratio, reps] = steps[Math.min(index, steps.length - 1)]
  return { ...scaled(load, ratio, bar), reps }
}

// Fills in every upcoming set. A load you change today carries to the sets after it.
export function upcomingSets(step: Step, previous: LoggedSet[], recent: LoggedSet[]): LoggedSet[] {
  const target = Array.isArray(step.reps) ? step.reps[0] : step.reps
  const planned = loadOf(step)
  const hasPlan = Object.keys(planned).length > 0
  // A planned load holds until its own slot has a set, so back-off sets don't inherit the top set.
  let last = recent.findLast(set => !hasPlan || step.logged.some(item => item.set === set))
  let before = step.logged.findLast(item => !item.set.isWarmup && key(item.name) === key(step.name))?.set
  let index = recent.length
  const sets = step.pending.map(({ kg, kgPerHand, reps, durationSeconds, ...kind }): LoggedSet => {
    const chosen = kg !== undefined || kgPerHand !== undefined
      ? loadOf({ kg: kg ?? undefined, kgPerHand: kgPerHand ?? undefined }) : undefined
    const own = { ...chosen, ...reps != null && { reps }, ...durationSeconds != null && { durationSeconds }, ...kind }
    if (kind.isWarmup) return { reps: 0, ...own }
    if (kind.isDrop) {
      const time = before?.durationSeconds && { durationSeconds: before.durationSeconds }
      before = { reps: before?.reps ?? target, ...time, ...chosen ?? scaled(before ?? {}, 0.8, barFor(step)), ...own }
      return before
    }
    const reference = previous[index]
    const changed = last && !sameLoad(last, hasPlan ? reference : previous[index - 1])
    const source = changed ? last : reference ?? last ?? previous.at(-1)
    const load = chosen ?? (last || !hasPlan ? loadOf(source ?? {}) : planned)
    const known = source && sameLoad(load, loadOf(source)) ? source.reps : undefined
    // A lighter load keeps the extra reps you managed with the heavier one.
    const usual = source && isLighter(load, source) ? Math.max(source.reps, target) : target
    const time = step.durationSeconds && { durationSeconds: step.durationSeconds }
    const set = { reps: step.durationSeconds ? 1 : known ?? usual, ...time, ...load, ...own }
    last = before = set
    index++
    return set
  })
  const warm = step.logged.filter(item => item.set.isWarmup).length
  const count = warm + sets.filter(set => set.isWarmup).length
  const first = sets.find(isWorking)
  let position = warm
  return sets.map((set, i) => {
    if (!set.isWarmup) return set
    const { reps, ...load } = ramp(loadOf(first ?? {}), position++, count, barFor(step))
    const chosen = step.pending[i]
    return {
      reps: chosen.reps ?? (step.durationSeconds ? 1 : reps),
      ...step.durationSeconds && { durationSeconds: chosen.durationSeconds ?? step.durationSeconds },
      ...chosen.kg === undefined && chosen.kgPerHand === undefined ? load : loadOf(set), isWarmup: true,
    }
  })
}

export function numeric(text: string, integer = false) {
  const value = Number(text.trim().replace(',', '.'))
  if (integer) return /^\d+$/.test(text.trim()) && Number.isSafeInteger(value) ? value : NaN
  return /^\d+(?:[.,]\d*)?$/.test(text.trim()) && Number.isFinite(value) ? value : NaN
}
