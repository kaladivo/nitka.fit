import {
  AppName, OwnerId, OwnerSecret, String as Text, createEvoluApp, createOwnerSecret,
  createQueryBuilder, createSharedOwner, createSlip21, getOrThrow, id,
  maxMutationSize, mnemonicToOwnerSecret, uint8ArrayToBase64Url, type Owner,
} from '@evolu/common'
import { createEvoluDeps, createRun } from '@evolu/web'
import type { Connection, ProfileRequest, ProfileStore } from '../shared/types.ts'
import { confirmSync, onOwnerRemoved } from './logout.ts'
import { parseRecoverySecret, recoverySecret } from './recovery.ts'
import { viewerKey } from './viewerKey.ts'
import { changes, connectionRows, readRecord, recordRows, relays, type Row } from './rows.ts'

const table = { id: id('NitkaRow'), payload: Text }
const schema = { fitness: table, connection: table }
const query = createQueryBuilder(schema)
const run = createRun(createEvoluDeps())

const accountKey = 'nitka.accountId'
class ProfileError extends Error {}

// Keep other tabs from writing between sync confirmation and local removal.
function exclusive<T>(task: () => Promise<T>) {
  return navigator.locks.request('nitka.profile', task)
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
  const selected = localStorage.getItem(accountKey)
  const app = await run.orThrow(createEvoluApp(schema, {
    appName: AppName.orThrow('Nitka'),
    createFirstAppOwner: false,
    startAppOwnerId: selected === null ? undefined : OwnerId.orThrow(selected),
    auth: { type: 'InstantStart' },
    transports: relays,
  }))
  try {
    if (secretToAdd) {
      if (app.current.get()) throw new ProfileError('Already logged in on this device. Reload Nitka to continue.')
      getOrThrow(await app.add(secretToAdd))
      localStorage.removeItem(accountKey)
    }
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

    const write = async (target: keyof typeof schema, owner: Owner, rows: Row[]) => {
      if (rows.some(row => db.getMutationSize(target, row) > maxMutationSize)) {
        throw new Error('One of these documents is too large to sync.')
      }
      await Promise.all(rows.map(row => new Promise<void>((onSuccess, onError) => {
        db.upsert(target, row, { owner, onSuccess, onError })
      })))
    }

    let pending = Promise.resolve()
    let closing: Promise<void> | undefined
    const enqueue = (task: () => Promise<void>) => {
      if (closing) return Promise.reject(new Error('Account closed.'))
      const done = exclusive(task)
      pending = done.catch(() => {})
      return done
    }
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
        return enqueue(() => write('fitness', fitness, rows))
      },
      setConnections(list, previous = connections()) {
        const rows = changes(connectionRows(previous), connectionRows(list))
        return enqueue(() => write('connection', master, rows))
      },
      onLogout(callback) {
        return onOwnerRemoved(app.appOwners, master.id, callback)
      },
      logout() {
        return enqueue(async () => {
          try {
            if (!await confirmSync(db, run.deps.syncState, [master, fitness])) {
              throw new ProfileError('Some changes may still be syncing. Check your connection and try logging out again.')
            }
            // Older versions left prior owners on the device. Never reopen one implicitly.
            if (app.appOwners.get().length > 1) localStorage.setItem(accountKey, master.id)
            getOrThrow(await app.remove(master.id))
          } catch (error) {
            if (error instanceof ProfileError) throw error
            throw new Error('Couldn’t log out. Reload Nitka and try again.')
          }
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
