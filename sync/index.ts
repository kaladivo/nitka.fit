import {
  AppName, OwnerSecret, String as Text, createAppOwner, createEvolu, createEvoluApp,
  createIdFromString, createOwnerSecret, createQueryBuilder, getOrThrow, id, mnemonicToOwnerSecret,
  ownerSecretToOwnerId, uint8ArrayToBase64Url, type Owner,
} from '@evolu/common'
import { createEvoluDeps, createRun } from '@evolu/web'
import type { Connection, ProfileRequest, ProfileStore } from '../shared/types.ts'
import { membershipId, profileData, ProfileError, schema } from './profile.ts'
import { confirmSync, logoutIfCurrent, onOwnerRemoved, whileCurrent } from './logout.ts'
import { parseRecoverySecret, recoverySecret } from './recovery.ts'
import { viewerKey } from './viewerKey.ts'
import { changes, connectionRows, readRecord, recordRows, relays, type Row } from './rows.ts'

const run = createRun(createEvoluDeps())

const device = { schema: { _account: { id: id('Account'), selected: Text } } }
const selectionId = createIdFromString<'Account'>('current')
const account = createQueryBuilder(device.schema)(q =>
  q.selectFrom('_account').select('selected').where('id', '=', selectionId))

// Keep other tabs from writing between sync confirmation and local removal.
function exclusive<T>(task: () => Promise<T>) {
  return run.deps.lockManager.request('nitka.profile', task)
}

const appName = AppName.orThrow('Nitka')
function openApp() {
  return run.orThrow(createEvoluApp(schema, {
    appName,
    createFirstAppOwner: false,
    startAppOwnerId: null,
    device,
    auth: { type: 'InstantStart' },
    transports: relays,
  }))
}

type App = Awaited<ReturnType<typeof openApp>>

async function selectAccount(app: App, secretToAdd?: OwnerSecret) {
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

async function currentAccountId() {
  if (await run.deps.getDevicePersistence() === 'NotPersisted') return null
  await using app = await openApp()
  return await selectAccount(app)
}

export async function prepareDeletion(input?: string) {
  const secret = parseRecoverySecret(input)
  if (input !== undefined && !secret) throw new ProfileError('Check your recovery secret and try again.')
  const appOwner = secret && createAppOwner(secret)
  const accountId = appOwner?.id ?? await exclusive(currentAccountId)
  if (!accountId) return null

  const remove = async (revoke: (link: Connection) => Promise<void>) => {
    try {
      await exclusive(async () => {
        await using app = await openApp()
        if (appOwner && !app.appOwners.get().some(owner => owner.id === accountId)) {
          // A recovery attempt must never leave a new login on this device.
          await using db = await run.ok(createEvolu(schema, { appName, appOwner, transports: relays, memoryOnly: true }))
          await profileData(db, run.deps.syncState).clearAccount(revoke)
          return
        }

        if (!appOwner && await selectAccount(app) !== accountId) {
          throw new ProfileError('Your login changed. Reload this page to review the current account.')
        }
        app.open(accountId)
        const current = app.current.get()
        if (current?.appOwner.id !== accountId) throw new ProfileError('Couldn’t open this account. Try again.')
        await whileCurrent(app.current, current, async () => {
          const profile = profileData(await current.evolu, run.deps.syncState)
          await profile.clearAccount(revoke)
        })
        getOrThrow(await app.remove(accountId))
      })
    } catch (error) {
      if (error instanceof ProfileError) throw error
      throw new Error('Couldn’t finish deleting the account. Please try again.')
    }
  }
  return { accountId, signedIn: !appOwner, remove }
}

export async function openProfile(request?: ProfileRequest): Promise<ProfileStore | null> {
  const login = request?.type === 'login' ? parseRecoverySecret(request.secret) : undefined
  if (request?.type === 'login' && !login) throw new Error('Check your recovery secret and try again.')
  try {
    return await exclusive(() => request?.type === 'create'
      ? open(createOwnerSecret(run.deps), request.notices) : open(login))
  } catch (error) {
    if (error instanceof ProfileError) throw error
    throw new Error('Couldn’t open Nitka. Check that this browser allows storage and try again.')
  }
}

async function open(secretToAdd?: OwnerSecret, notices?: string): Promise<ProfileStore | null> {
  if (await run.deps.getDevicePersistence() === 'NotPersisted') {
    throw new ProfileError('Storage unavailable. Open Nitka outside private browsing to keep your workouts.')
  }
  const app = await openApp()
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
    const { master, fitness, secret, release, data, privateData, membership, commit, clearAccount } =
      profileData(db, run.deps.syncState)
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
      const done = exclusive(task)
      pending = done.catch(() => {})
      return done
    }
    const write = (target: keyof typeof schema, owner: Owner, rows: Row[]) =>
      enqueue(() => whileCurrent(app.current, current, async () => {
        if (deleted) throw new Error('Account deleted.')
        await commit(target, owner, rows)
      }))
    if (notices) {
      const payload = JSON.stringify({ notices, acceptedAt: new Date().toISOString() })
      await commit('membership', master, [{ id: membershipId, payload }])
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
