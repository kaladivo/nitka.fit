import {
  AppName, OwnerSecret, String as Text, createEvoluApp, createIdFromString, createOwnerSecret,
  createQueryBuilder, createSharedOwner, createSlip21, getOrThrow, id,
  maxMutationSize, mnemonicToOwnerSecret, ownerSecretToOwnerId, uint8ArrayToBase64Url, type Owner,
} from '@evolu/common'
import { createEvoluDeps, createRun } from '@evolu/web'
import type { Connection, ProfileRequest, ProfileStore } from '../shared/types.ts'
import { confirmSync, onOwnerRemoved, whileCurrent } from './logout.ts'
import { parseRecoverySecret, recoverySecret } from './recovery.ts'
import { viewerKey } from './viewerKey.ts'
import { changes, connectionRows, readRecord, recordRows, relays, type Row } from './rows.ts'

const table = { id: id('NitkaRow'), payload: Text }
const schema = { fitness: table, connection: table }
const query = createQueryBuilder(schema)
const run = createRun(createEvoluDeps())

const device = { schema: { _account: { id: id('Account'), selected: Text } } }
const accountId = createIdFromString<'Account'>('current')
const account = createQueryBuilder(device.schema)(q =>
  q.selectFrom('_account').select('selected').where('id', '=', accountId))
class ProfileError extends Error {}

// Keep other tabs from writing between sync confirmation and local removal.
function exclusive<T>(task: () => Promise<T>) {
  return run.deps.lockManager.request('nitka.profile', task)
}

export async function openProfile(request?: ProfileRequest): Promise<ProfileStore | null> {
  const login = request?.type === 'login' ? parseRecoverySecret(request.secret) : undefined
  if (request?.type === 'login' && !login) throw new Error('Check your recovery secret and try again.')
  try {
    return await exclusive(() => open(request?.type === 'create' ? createOwnerSecret(run.deps) : login))
  } catch (error) {
    if (error instanceof ProfileError) throw error
    throw new Error('Couldn’t open Nitka. Check that this browser allows storage and try again.')
  }
}

async function open(secretToAdd?: OwnerSecret): Promise<ProfileStore | null> {
  if (await run.deps.getDevicePersistence() === 'NotPersisted') {
    throw new ProfileError('Storage unavailable. Open Nitka outside private browsing to keep your workouts.')
  }
  const app = await run.orThrow(createEvoluApp(schema, {
    appName: AppName.orThrow('Nitka'),
    createFirstAppOwner: false,
    startAppOwnerId: null,
    device,
    auth: { type: 'InstantStart' },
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

    const listeners = new Set<() => void>()
    const notify = () => listeners.forEach(callback => callback())
    const unsubscribe = [db.subscribeQuery(data)(notify), db.subscribeQuery(privateData)(notify)]
    await Promise.all([db.loadQuery(data, { cache: false }), db.loadQuery(privateData, { cache: false })])
    const snapshot = () => readRecord(db.getQueryRows(data))
    const connections = (): Connection[] => db.getQueryRows(privateData)
      .flatMap(row => row.payload ? [JSON.parse(row.payload)] : [])

    let pending = Promise.resolve()
    let closing: Promise<void> | undefined
    let loggingOut: Promise<void> | undefined
    const enqueue = (task: () => Promise<void>) => {
      if (closing) return Promise.reject(new Error('Account closed.'))
      const done = exclusive(task)
      pending = done.catch(() => {})
      return done
    }
    const write = (target: keyof typeof schema, owner: Owner, rows: Row[]) =>
      enqueue(() => whileCurrent(app.current, current, async () => {
        if (rows.some(row => db.getMutationSize(target, row) > maxMutationSize)) {
          throw new Error('One of these documents is too large to sync.')
        }
        await Promise.all(rows.map(row => new Promise<void>((onSuccess, onError) => {
          db.upsert(target, row, { owner, onSuccess, onError })
        })))
      }))

    return {
      accountId: master.id,
      recoverySecret: recoverySecret(mnemonicToOwnerSecret(master.mnemonic)),
      secret: uint8ArrayToBase64Url(secret),
      viewerKey: viewerKey(fitness),
      snapshot,
      get connections() { return connections() },
      subscribe(callback) {
        listeners.add(callback)
        return () => listeners.delete(callback)
      },
      save(record, previous = snapshot()) {
        const rows = changes(recordRows(previous), recordRows(record))
        return write('fitness', fitness, rows)
      },
      setConnections(list, previous = connections()) {
        const rows = changes(connectionRows(previous), connectionRows(list))
        return write('connection', master, rows)
      },
      onLogout(callback) {
        return onOwnerRemoved(app.appOwners, master.id, callback)
      },
      logout() {
        return loggingOut ??= enqueue(async () => {
          if (!app.appOwners.get().some(owner => owner.id === master.id)) return
          const synced = await whileCurrent(app.current, current, () =>
            confirmSync(db, run.deps.syncState, [master, fitness]))
          if (!synced) {
            throw new ProfileError('Some changes may still be syncing. Check your connection and try logging out again.')
          }
          if (app.current.get() === current) getOrThrow(await app.remove(master.id))
        }).catch(error => {
          loggingOut = undefined
          if (error instanceof ProfileError) throw error
          throw new Error('Couldn’t log out. Reload Nitka and try again.')
        })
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
