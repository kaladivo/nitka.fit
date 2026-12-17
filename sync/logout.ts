import {
  getOrThrow, type AppOwnerEntry, type Evolu, type EvoluSchema, type Owner,
  type OwnerId, type ReadonlyStore, type SyncState,
} from '@evolu/common'
import { syncStateToRelaySyncStates } from '@evolu/common/local-first'

type Database = Pick<Evolu<EvoluSchema>, 'name' | 'loadOwnerUsage' | 'requestSync'>

class AccountClosed extends Error {}

// Evolu drops pending mutation callbacks when another tab removes this database.
export async function whileCurrent<T, R>(current: ReadonlyStore<T | null>, expected: T, task: () => Promise<R>) {
  if (current.get() !== expected) throw new AccountClosed('Account closed.')
  const removed = Promise.withResolvers<never>()
  const stop = current.subscribe(() => {
    if (current.get() !== expected) removed.reject(new AccountClosed('Account closed.'))
  })
  try {
    return await Promise.race([task(), removed.promise])
  } finally {
    stop()
  }
}

export async function logoutIfCurrent<T>(
  current: ReadonlyStore<T | null>, expected: T, prepare: () => Promise<void>, remove: () => Promise<void>,
) {
  try {
    await whileCurrent(current, expected, prepare)
  } catch (error) {
    if (error instanceof AccountClosed) return
    throw error
  }
  if (current.get() === expected) await remove()
}

export function onOwnerRemoved(owners: ReadonlyStore<readonly AppOwnerEntry[]>, id: OwnerId, callback: () => void) {
  const check = () => {
    if (owners.get().some(owner => owner.id === id)) return
    stop()
    callback()
  }
  const stop = owners.subscribe(check)
  check()
  return stop
}

export async function confirmSync(
  db: Database,
  state: ReadonlyStore<SyncState | null>,
  owners: Owner[],
  timeout = 8000,
  requiredRelays = 1,
): Promise<boolean> {
  // Deletion must pull even a locally empty owner before deciding what to clear.
  let stored = owners
  if (requiredRelays === 1) {
    const usage = await Promise.all(owners.map(owner => db.loadOwnerUsage(owner)))
    stored = owners.filter((_, i) => getOrThrow(usage[i]) !== null)
  }
  if (!stored.length) return true

  // Compare only worker timestamps. A round can start and finish in the same clock tick.
  const checks = stored.map(owner => {
    const routes = () => syncStateToRelaySyncStates(state.get(), db.name, owner.id)
    const previous = new Map(routes().map(({ route }) => [route.transportId, route.completeAt]))
    return () => {
      let fresh = 0
      for (const { route } of routes()) {
        if (route.type === 'Pending') previous.set(route.transportId, null)
        if (route.type === 'Complete' && previous.has(route.transportId) &&
          previous.get(route.transportId) !== route.completeAt) fresh++
      }
      return fresh >= requiredRelays
    }
  })
  const result = Promise.withResolvers<boolean>()
  const timer = setTimeout(() => result.resolve(false), timeout)
  const stop = state.subscribe(() => {
    if (checks.map(check => check()).every(Boolean)) result.resolve(true)
  })
  try {
    for (const owner of stored) db.requestSync(owner.id)
    return await result.promise
  } finally {
    clearTimeout(timer)
    stop()
  }
}
