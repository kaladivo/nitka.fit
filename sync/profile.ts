import {
  AppName, OwnerSecret, String as Text, createEvoluApp, createIdFromString, createOwnerSecret,
  createQueryBuilder, createSharedOwner, createSlip21, getOrThrow, id,
  maxMutationSize, mnemonicToOwnerSecret, ownerSecretToOwnerId, uint8ArrayToBase64Url, type Owner, type Run,
} from '@evolu/common'
import type { EvoluAppAuth, EvoluDeps } from '@evolu/common/local-first'
import type { Connection, ProfileRequest, ProfileStore } from '../shared/types.ts'
import { confirmSync, logoutIfCurrent, onOwnerRemoved, whileCurrent } from './logout.ts'
import { parseRecoverySecret, recoverySecret } from './recovery.ts'
import { viewerKey } from './viewerKey.ts'
import { changes, connectionRows, readRecord, recordRows, relays, type Row } from './rows.ts'

const table = { id: id('NitkaRow'), payload: Text }
const schema = { fitness: table, connection: table, membership: table }
const membershipId = createIdFromString<'NitkaRow'>('account')
const query = createQueryBuilder(schema)
export const appName = AppName.orThrow('Nitka')

const device = { schema: { _account: { id: id('Account'), selected: Text } } }
const accountId = createIdFromString<'Account'>('current')
const account = createQueryBuilder(device.schema)(q =>
  q.selectFrom('_account').select('selected').where('id', '=', accountId))
class ProfileError extends Error {}

// Keep other tabs from writing between sync confirmation and local removal.
function exclusive<T>(run: Run<EvoluDeps>, task: () => Promise<T>) {
  return run.deps.lockManager.request('nitka.profile', task)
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
  const app = await run.orThrow(createEvoluApp(schema, {
    appName,
    createFirstAppOwner: false,
    startAppOwnerId: null,
    device,
    auth,
    transports: relays,
  }))
  try {
    // Pin the latest legacy owner once. Removing it must never reopen an older one.
    const [row] = await app.device.loadQuery(account, { cache: false })
    const owners = app.appOwners.get()
    const active = row ? owners.find(owner => owner.id === row.selected) : owners[0]
    if (secretToAdd && active) throw new ProfileError('Already logged in on this device. Reload Nitka to continue.')
    const selected = secretToAdd ? ownerSecretToOwnerId(secretToAdd) : active?.id
    if (selected && row?.selected !== selected) {
      await new Promise<void>((onSuccess, onError) => {
        app.device.upsert('_account', { id: accountId, selected }, { onSuccess, onError })
      })
    }
    if (secretToAdd) getOrThrow(await app.add(secretToAdd))
    else if (active) app.open(active.id)
    const current = app.current.get()
    if (!current) {
      await app[Symbol.asyncDispose]()
      return null
    }
    const db = await current.evolu
    const master = db.appOwner
    const secret = OwnerSecret.orThrow(createSlip21(master.encryptionKey, ['Nitka', 'fitness', 1]))
    const fitness = createSharedOwner(secret)
    const release = db.useOwner(fitness)
    const data = query(q => q.selectFrom('fitness').select(['id', 'payload'])
      .where('ownerId', '=', fitness.id).orderBy('id'))
    const privateData = query(q => q.selectFrom('connection').select(['id', 'payload'])
      .where('ownerId', '=', master.id).orderBy('id'))

    const membership = query(q => q.selectFrom('membership').select(['id', 'payload'])
      .where('ownerId', '=', master.id).where('id', '=', membershipId))
    let deleted = false
    const listeners = new Set<() => void>()
    const notify = () => listeners.forEach(callback => callback())
    const refreshMembership = () => {
      deleted = db.getQueryRows(membership)[0]?.payload === 'deleted'
      notify()
    }
    const unsubscribe = [db.subscribeQuery(data)(notify), db.subscribeQuery(privateData)(notify),
      db.subscribeQuery(membership)(refreshMembership)]
    await Promise.all([data, privateData, membership].map(q => db.loadQuery(q, { cache: false })))
    refreshMembership()
    const snapshot = () => readRecord(db.getQueryRows(data))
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
    async function commit(target: keyof typeof schema, owner: Owner, rows: Row[]) {
      if (rows.some(row => db.getMutationSize(target, row) > maxMutationSize)) {
        throw new Error('One of these documents is too large to sync.')
      }
      await Promise.all(rows.map(row => new Promise<void>((onSuccess, onError) => {
        db.upsert(target, row, { owner, onSuccess, onError })
      })))
    }
    const write = (target: keyof typeof schema, owner: Owner, rows: Row[], guard?: () => boolean) =>
      enqueue(() => whileCurrent(app.current, current, async () => {
        if (deleted) throw new Error('Account deleted.')
        if (guard && !guard()) throw new Error('Workout changed.')
        await commit(target, owner, rows)
      }))
    if (notices) {
      const payload = JSON.stringify({ notices, acceptedAt: new Date().toISOString() })
      await commit('membership', master, [{ id: membershipId, payload }])
    }

    async function clearAccount(revoke: (link: Connection) => Promise<void>) {
      const reconcile = () => confirmSync(db, run.deps.syncState, [master, fitness], 12_000, relays.length)
      if (!await reconcile()) throw new ProfileError('Both sync relays must be online before you can delete your account. Try again later.')
      const links = await db.loadQuery(privateData, { cache: false })
      try {
        await Promise.all(links.flatMap(row => row.payload ? [revoke(JSON.parse(row.payload))] : []))
      } catch {
        throw new ProfileError('Couldn’t disconnect every assistant. Some may already be disconnected. Retry deletion.')
      }
      const clear = (rows: readonly { id: Row['id']; payload: string | null }[]) =>
        rows.filter(row => row.payload).map(({ id }) => ({ id, payload: '' }))
      const records = await db.loadQuery(data, { cache: false })
      await Promise.all([commit('fitness', fitness, clear(records)), commit('connection', master, clear(links))])
      async function verifyClear() {
        if (!await reconcile()) throw new ProfileError('Couldn’t confirm deletion on both relays. Retry to finish.')
        const results = await Promise.all([data, privateData].map(q => db.loadQuery(q, { cache: false })))
        if (results.some(rows => rows.some(row => row.payload))) {
          throw new ProfileError('Deletion is incomplete. Stop editing on other devices and try again.')
        }
      }
      await verifyClear()
      await commit('membership', master, [{ id: membershipId, payload: 'deleted' }])
      await verifyClear()
    }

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
        return write('fitness', fitness, rows, guard && (() => guard(snapshot())))
      },
      setConnections(list, previous = connections()) {
        const rows = changes(connectionRows(previous), connectionRows(list))
        return write('connection', master, rows)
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
