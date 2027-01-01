import {
  AppName, OwnerSecret, String as Text, createEvoluApp, createIdFromString, createOwnerSecret,
  createQueryBuilder, getOrThrow, id, mnemonicToOwnerSecret, ownerSecretToOwnerId,
  uint8ArrayToBase64Url, type Run,
} from '@evolu/common'
import type { EvoluAppAuth, EvoluDeps } from '@evolu/common/local-first'
import type { Connection, ProfileRequest, ProfileStore } from '../shared/types.ts'
import { membershipId, profileData, ProfileError, schema } from './profileData.ts'
import type { AlertState, PlanEdit } from '../shared/planChanges.ts'
import { confirmSync, logoutIfCurrent, onOwnerRemoved, whileCurrent } from './logout.ts'
import { parseRecoverySecret, recoverySecret } from './recovery.ts'
import { viewerKey } from './viewerKey.ts'
import { changes, connectionRows, nutritionRows, planWrites, readNutrition, readRecord, recordRows, relays } from './rows.ts'

const device = { schema: { _account: { id: id('Account'), selected: Text } } }
const selectionId = createIdFromString<'Account'>('current')
const account = createQueryBuilder(device.schema)(q =>
  q.selectFrom('_account').select('selected').where('id', '=', selectionId))

// Keep other tabs from writing between sync confirmation and local removal.
export function exclusive<T>(run: Run<EvoluDeps>, task: () => Promise<T>) {
  return run.deps.lockManager.request('nitka.profile', task)
}

export const appName = AppName.orThrow('Nitka')
export function openApp(run: Run<EvoluDeps>, auth: EvoluAppAuth) {
  return run.orThrow(createEvoluApp(schema, {
    appName,
    createFirstAppOwner: false,
    startAppOwnerId: null,
    device,
    auth,
    transports: relays,
  }))
}

type App = Awaited<ReturnType<typeof openApp>>

export async function selectAccount(app: App, secretToAdd?: OwnerSecret) {
  // Pin the latest legacy owner once. Removing it must never reopen an older one.
  const [row] = await app.device.loadQuery(account, { cache: false })
  const owners = app.appOwners.get()
  const active = row ? owners.find(owner => owner.id === row.selected) : owners[0]
  if (secretToAdd && active) throw new ProfileError('Already logged in on this device. Reload Nitka to continue.')
  const selected = secretToAdd ? ownerSecretToOwnerId(secretToAdd) : active?.id
  if (selected && row?.selected !== selected) {
    await new Promise<void>((onSuccess, onError) => {
      app.device.upsert('_account', { id: selectionId, selected }, { onSuccess, onError })
    })
  }
  return selected
}

export async function open(run: Run<EvoluDeps>, auth: EvoluAppAuth, request?: ProfileRequest): Promise<ProfileStore | null> {
  const login = request?.type === 'login' ? parseRecoverySecret(request.secret) : undefined
  if (request?.type === 'login' && !login) throw new Error('Check your recovery secret and try again.')
  try {
    return await exclusive(run, () => request?.type === 'create'
      ? openStore(run, auth, createOwnerSecret(run.deps), request.notices) : openStore(run, auth, login))
  } catch (error) {
    if (error instanceof ProfileError) throw error
    throw new Error('Couldn’t open Nitka. Check that this device allows storage and try again.')
  }
}

async function openStore(run: Run<EvoluDeps>, auth: EvoluAppAuth, secretToAdd?: OwnerSecret, notices?: string): Promise<ProfileStore | null> {
  if (await run.deps.getDevicePersistence() === 'NotPersisted') {
    throw new ProfileError('Storage unavailable. Open Nitka outside private browsing to keep your workouts.')
  }
  const app = await openApp(run, auth)
  try {
    const selected = await selectAccount(app, secretToAdd)
    if (secretToAdd) getOrThrow(await app.add(secretToAdd))
    else if (selected) app.open(selected)
    const current = app.current.get()
    if (!current) {
      await app[Symbol.asyncDispose]()
      return null
    }
    const db = await current.evolu
    const { master, fitness, secret, release, data, nutrition, privateData, membership, commit, clearAccount } =
      profileData(db, run.deps.syncState)
    let deleted = false
    const listeners = new Set<() => void>()
    const notify = () => listeners.forEach(callback => callback())
    const refreshMembership = () => {
      deleted = db.getQueryRows(membership)[0]?.payload === 'deleted'
      notify()
    }
    const unsubscribe = [...[data, nutrition, privateData].map(q => db.subscribeQuery(q)(notify)),
      db.subscribeQuery(membership)(refreshMembership)]
    await Promise.all([data, nutrition, privateData, membership].map(q => db.loadQuery(q, { cache: false })))
    refreshMembership()
    const snapshot = () => ({
      ...readRecord(db.getQueryRows(data)), ...readNutrition(db.getQueryRows(nutrition)),
    })
    function planEdits() {
      const edits: PlanEdit[] = []
      readRecord(db.getQueryRows(data), edits)
      return edits
    }
    const connections = (): Connection[] => db.getQueryRows(privateData)
      .flatMap(row => row.payload ? [JSON.parse(row.payload)] : [])

    let pending = Promise.resolve()
    let closing: Promise<void> | undefined
    let loggingOut: Promise<void> | undefined
    const enqueue = (task: () => Promise<void>) => {
      if (closing) return Promise.reject(new Error('Account closed.'))
      const done = exclusive(run, task)
      pending = done.catch(() => {})
      return done
    }
    const write = (task: () => Promise<void>, guard?: () => boolean) =>
      enqueue(() => whileCurrent(app.current, current, async () => {
        if (deleted) throw new Error('Account deleted.')
        if (guard && !guard()) throw new Error('Workout changed.')
        await task()
      }))
    if (notices) {
      const payload = JSON.stringify({ notices, acceptedAt: new Date().toISOString() })
      await commit(master, ['membership', [{ id: membershipId, payload }]])
    }

    const localAlerts = createQueryBuilder(schema)(q => q.selectFrom('_alerts').select('payload').where('id', '=', membershipId))
    const [savedAlerts] = await db.loadQuery(localAlerts, { cache: false })
    let alertState: AlertState = savedAlerts?.payload ? JSON.parse(savedAlerts.payload) : { since: Date.now(), read: [] }
    if (!savedAlerts?.payload) await commit(master, ['_alerts', [{ id: membershipId, payload: JSON.stringify(alertState) }]])

    function remove(prepare: () => Promise<void>, failure: string) {
      return loggingOut ??= enqueue(async () => {
        if (!app.appOwners.get().some(owner => owner.id === master.id)) return
        await logoutIfCurrent(app.current, current, prepare, async () => { getOrThrow(await app.remove(master.id)) })
      }).catch(error => {
        loggingOut = undefined
        if (error instanceof ProfileError) throw error
        throw new Error(failure)
      })
    }

    return {
      accountId: master.id,
      planEdits,
      get alertState() { return alertState },
      saveAlerts(patch) {
        return enqueue(() => whileCurrent(app.current, current, async () => {
          if (deleted) throw new Error('Account deleted.')
          const next = { ...alertState, ...patch }
          await commit(master, ['_alerts', [{ id: membershipId, payload: JSON.stringify(next) }]])
          alertState = next
          notify()
        }))
      },
      syncPlan: () => confirmSync(db, run.deps.syncState, [fitness], 5000, relays.length),
      recoverySecret: recoverySecret(mnemonicToOwnerSecret(master.mnemonic)),
      secret: uint8ArrayToBase64Url(secret),
      viewerKey: viewerKey(fitness),
      snapshot,
      requestSync() {
        db.requestSync(master.id)
        db.requestSync(fitness.id)
      },
      async refreshWorkout() {
        await confirmSync(db, run.deps.syncState, [fitness], 1500, relays.length)
      },
      get connections() { return connections() },
      subscribe(callback) {
        listeners.add(callback)
        return () => listeners.delete(callback)
      },
      save(record, previous = snapshot(), guard) {
        const rows = changes(recordRows(previous), recordRows(record))
        if (record.plans !== previous.plans) planWrites(rows, previous.plans, record.plans, planEdits())
        const nutritionChanges = changes(nutritionRows(previous), nutritionRows(record))
        return write(() => commit(fitness, ['fitness', rows], ['nutrition', nutritionChanges]),
          guard && (() => guard(snapshot())))
      },
      setConnections(list, previous = connections()) {
        const rows = changes(connectionRows(previous), connectionRows(list))
        return write(() => commit(master, ['connection', rows]))
      },
      onLogout(callback) {
        return onOwnerRemoved(app.appOwners, master.id, callback)
      },
      get deleted() { return deleted },
      deleteAccount(revoke) {
        return remove(() => clearAccount(revoke), 'Couldn’t finish deleting the account. Please try again.')
      },
      logout() {
        return remove(async () => {
          if (!await confirmSync(db, run.deps.syncState, [master, fitness])) {
            throw new ProfileError('Some changes may still be syncing. Check your connection and try logging out again.')
          }
        }, 'Couldn’t log out. Reload Nitka and try again.')
      },
      close() {
        return closing ??= pending.then(async () => {
          listeners.clear()
          unsubscribe.forEach(stop => stop())
          release()
          await app[Symbol.asyncDispose]()
        })
      },
    }
  } catch (error) {
    await app[Symbol.asyncDispose]()
    throw error
  }
}
