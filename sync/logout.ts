import {
  getOrThrow, type AppOwnerEntry, type Evolu, type EvoluSchema, type Owner,
  type OwnerId, type ReadonlyStore, type SyncState,
} from '@evolu/common'
import { syncStateToRelaySyncStates } from '@evolu/common/local-first'

type Database = Pick<Evolu<EvoluSchema>, 'name' | 'loadOwnerUsage' | 'requestSync'>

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
): Promise<boolean> {
  const usage = await Promise.all(owners.map(owner => db.loadOwnerUsage(owner)))
  const stored = owners.filter((_, i) => getOrThrow(usage[i]) !== null)
  if (!stored.length) return true

  // A cached Complete route can predate the final local save.
  const since = Date.now()
  for (const owner of stored) db.requestSync(owner.id)
  return new Promise(resolve => {
    const finish = (synced: boolean) => {
      clearTimeout(timer)
      unsubscribe()
      resolve(synced)
    }
    const timer = setTimeout(() => finish(false), timeout)
    const unsubscribe = state.subscribe(() => {
      const synced = stored.every(owner => syncStateToRelaySyncStates(state.get(), db.name, owner.id)
        .some(({ route }) => route.type === 'Complete' && route.lastSentAt >= since))
      if (synced) finish(true)
    })
  })
}
