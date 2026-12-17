import type { Activity, Exercise, LoggedSet, Session } from '../../../shared/types'

type Result = NonNullable<Session['exercises']>[number] & { nitkaSlot?: string; nitkaSwapId?: string; replaces?: string }
type LiveState = {
  since?: number | null
  remainderMs?: number
  restStart?: number
  restEnd?: number
  added?: Exercise[]
  selected?: { slot: string; extraAt?: number }
}

export type LiveSession = Omit<Session, 'exercises'> & { nitkaLive?: LiveState; exercises?: Result[] }
export type Step = Exercise & { slot: string; planned: string; done: number }

export function running(session: LiveSession) {
  return session.nitkaLive?.since !== null
}

function elapsedMs(session: LiveSession, now: number) {
  const since = session.nitkaLive?.since
  const baseline = since === undefined ? Date.parse(session.startedAt ?? '') : since
  const delta = baseline != null && Number.isFinite(baseline) ? Math.max(0, now - baseline) : 0
  if (since === undefined) return Math.max(delta, (session.durationSeconds ?? 0) * 1000)
  return (session.durationSeconds ?? 0) * 1000 + (session.nitkaLive?.remainderMs ?? 0) + delta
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
    // v1 allows repeated exercise names and has no exercise IDs.
    const slot = JSON.stringify([name, index])
    let current = exercise.name
    let done = 0
    for (const result of session.exercises ?? []) {
      const { nitkaSlot, replaces } = result
      const matches = [name, key(current)].includes(key(replaces || result.name))
      if (nitkaSlot ? nitkaSlot !== slot : index !== 0 || !matches) continue
      done += result.sets.filter(working).length
      if (replaces) current = result.name
    }
    return { ...exercise, planned: exercise.name, name: current, slot, done }
  })
}

function selection(step: Step) {
  return step.done >= step.sets ? { slot: step.slot, extraAt: step.done } : { slot: step.slot }
}

export function selectStep(session: LiveSession, step: Step): LiveSession {
  return { ...session, nitkaLive: { ...session.nitkaLive, selected: selection(step) } }
}

export function nextStep(list: Step[], session?: LiveSession) {
  const selected = session?.nitkaLive?.selected
  const chosen = selected && list.find(item => item.slot === selected.slot)
  // An assistant may have completed the slot since it was selected.
  if (chosen && (chosen.done < chosen.sets || selected.extraAt === chosen.done)) return chosen
  const first = list.find(step => step.done < step.sets)
  if (!first?.superset) return first
  return list.reduce((next, step) => step.superset === first.superset && step.done < step.sets && step.done < next.done ? step : next, first)
}

function selectionAfterSet(list: Step[], step: Step, set: LoggedSet) {
  if (set.isWarmup) return selection(step)
  if (!step.superset) return step.done + 1 < step.sets ? selection(step) : undefined
  const group = list.filter(item => item.superset === step.superset)
  const index = group.findIndex(item => item.slot === step.slot)
  const next = nextStep([...group.slice(index + 1), ...group.slice(0, index), { ...step, done: step.done + 1 }])
  return next && selection(next)
}

export function swap(session: LiveSession, step: Step, name: string) {
  const replacement: Result = { name, replaces: step.name, nitkaSlot: step.slot, sets: [] }
  return update(session, { exercises: [...session.exercises ?? [], replacement] }, { selected: selection(step) })
}

export function logSet(session: LiveSession, list: Step[], step: Step, set: LoggedSet, now = Date.now()) {
  const exercises: Result[] = [...session.exercises ?? []]
  if (set.id && exercises.some(result => result.sets.some(logged => logged.id === set.id))) return session
  const last = exercises.at(-1)
  const firstSlot = list.find(item => item.name === step.name)?.slot
  if (last?.name === step.name && (last.nitkaSlot ?? firstSlot) === step.slot) {
    exercises[exercises.length - 1] = { ...last, sets: [...last.sets, set] }
  } else {
    exercises.push({ name: step.name, nitkaSlot: step.slot, sets: [set] })
  }
  const inRound = step.superset && list.some(other => other.superset === step.superset && other.slot !== step.slot
    && other.done < other.sets && other.done <= step.done)
  const rest = set.isWarmup || inRound ? 0 : step.restSec ?? 90
  const restStart = seconds(session, now)
  const selected = set.isWarmup || session.nitkaLive?.selected?.slot === step.slot
    ? selectionAfterSet(list, step, set) : undefined
  return update(session, { exercises }, { restStart, restEnd: restStart + rest, selected }, now)
}

export function previousSets(sessions: Session[], name: string) {
  const previous = sessions.filter(session => session.status === 'completed')
    .sort((a, b) => Date.parse(b.startedAt ?? '') - Date.parse(a.startedAt ?? ''))
  for (const session of previous) {
    const sets = setsFor(session, name)
    if (sets.length) return sets
  }
  return []
}

export function setsFor(session: Session, name: string) {
  return (session.exercises ?? []).flatMap(ex => key(ex.name) === key(name) ? ex.sets.filter(working) : [])
}

export function numeric(text: string, integer = false) {
  const value = Number(text.trim().replace(',', '.'))
  if (integer) return /^\d+$/.test(text.trim()) && Number.isSafeInteger(value) ? value : NaN
  return /^\d+(?:[.,]\d*)?$/.test(text.trim()) && Number.isFinite(value) ? value : NaN
}
