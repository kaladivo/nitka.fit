import { isWorking } from '../../../shared/workout'
import type { LoggedSet, Session } from '../../../shared/types'
import { exerciseKey } from '../../../shared/exercises'

const loadOf = (set: LoggedSet) => set.kgPerHand ?? set.kg ?? 0
const perHand = (set: LoggedSet) => !!set.kgPerHand

// Epley one-rep estimate for loaded sets, reps or seconds for unloaded ones.
function score(set: LoggedSet) {
  const load = loadOf(set)
  if (set.durationSeconds) return load ? load * set.durationSeconds : set.durationSeconds
  return load ? load * (1 + set.reps / 30) : set.reps
}

// Returns your heaviest load when this one looks like a typing mistake, such as 1350 for 135.
export function suspicious(set: LoggedSet, past: LoggedSet[]) {
  const heaviest = Math.max(0, ...past.filter(other => perHand(other) === perHand(set)).map(loadOf))
  return heaviest > 0 && loadOf(set) >= heaviest * 2 && loadOf(set) - heaviest >= 20 ? heaviest : undefined
}

export const topSet = (sets: LoggedSet[]) => sets.filter(isWorking)
  .reduce<LoggedSet | undefined>((top, set) => !top || score(set) > score(top) ? set : top, undefined)

// The working sets of a session by movement, however they were spread over supersets and swaps.
export function movements(session: Pick<Session, 'exercises'>) {
  const found = new Map<string, { name: string; exerciseId?: string; durationSeconds?: number; sets: LoggedSet[] }>()
  for (const { name, exerciseId, sets } of session.exercises ?? []) {
    for (const set of sets.filter(isWorking)) {
      const key = exerciseKey({ name, exerciseId }) + (set.durationSeconds ? ' timed' : '')
      const movement = found.get(key) ?? { name, exerciseId, durationSeconds: set.durationSeconds, sets: [] }
      movement.sets.push(set)
      found.set(key, movement)
    }
  }
  return [...found.values()]
}

const signed = (value: number, unit: string) => (value > 0 ? '+' : '−') + Math.round(Math.abs(value) * 100) / 100 + ' ' + unit

export function change(now: LoggedSet, before: LoggedSet) {
  if (perHand(now) !== perHand(before) || !now.durationSeconds !== !before.durationSeconds) return
  const load = loadOf(now) - loadOf(before)
  if (load) return signed(load, perHand(now) ? 'kg/hand' : 'kg')
  const by = now.durationSeconds ? now.durationSeconds - before.durationSeconds! : now.reps - before.reps
  return by ? signed(by, now.durationSeconds ? 's' : Math.abs(by) === 1 ? 'rep' : 'reps') : 'Same as last time'
}

export function isBest(set: LoggedSet, past: LoggedSet[]) {
  if (!isWorking(set) || !set.reps) return false
  const similar = past.filter(other => isWorking(other) && !other.durationSeconds === !set.durationSeconds
    && perHand(other) === perHand(set) && !loadOf(other) === !loadOf(set))
  return similar.length > 0 && similar.every(other => score(set) > score(other))
}
