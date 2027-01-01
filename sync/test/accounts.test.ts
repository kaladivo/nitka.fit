import assert from 'node:assert/strict'
import test from 'node:test'
import {
  Millis, NonNegativeInt, OwnerSecret, RelayUrl, createAppOwner, createIdFromString,
  createOwnerSecret, createRandomBytes, createSharedOwner, createSlip21, createStore,
  ok, ownerSecretToMnemonic, testAppOwner, testCreateLockManager, testName, testOwnerSecret, uint8ArrayToBase64Url,
  type AppOwnerEvolu, type OwnerId, type SyncState,
} from '@evolu/common'
import { confirmSync, logoutIfCurrent, onOwnerRemoved, whileCurrent } from '../logout.ts'
import { membershipId, profileData, schema } from '../profileData.ts'
import type { Row } from '../rows.ts'
import { parseRecoverySecret, recoverySecret } from '../recovery.ts'
import { parseViewerKey, viewerKey } from '../viewerKey.ts'

const master = testAppOwner
const secret = OwnerSecret.orThrow(createSlip21(master.encryptionKey, ['Nitka', 'fitness', 1]))
const fitness = createSharedOwner(secret)

test('a fresh account recovers the same master identity from a single secret', () => {
  const key = createOwnerSecret({ randomBytes: createRandomBytes() })
  const backup = recoverySecret(key)
  assert.match(backup, /^nitka-v1\.[a-zA-Z0-9_-]{43}\.[a-zA-Z0-9_-]{6}$/)
  assert.deepEqual(createAppOwner(parseRecoverySecret(' ' + backup + '\n')!), createAppOwner(key))
  assert.equal(parseViewerKey(backup), undefined)
})

test('legacy 24-word credentials preserve the master, separate from fitness and viewer credentials', () => {
  const restored = parseRecoverySecret(master.mnemonic.toUpperCase().replaceAll(' ', '\n'))
  assert.deepEqual(restored, testOwnerSecret)
  assert.deepEqual(parseRecoverySecret(recoverySecret(restored!)), testOwnerSecret)
  for (const invalid of [viewerKey(fitness), uint8ArrayToBase64Url(secret), uint8ArrayToBase64Url(testOwnerSecret),
    ownerSecretToMnemonic(OwnerSecret.orThrow(new Uint8Array(16))), 'abandon '.repeat(24)]) {
    assert.equal(parseRecoverySecret(invalid), undefined)
  }
})

test('invalid versions, noncanonical base64url and single-character typos fail', () => {
  const backup = recoverySecret(OwnerSecret.orThrow(new Uint8Array(32)))
  const [version, key, checksum] = backup.split('.')
  for (const invalid of [undefined, null, {}, '', version, backup + '.', backup.replace('v1', 'v2'), backup.slice(0, -1),
    [version, key + '=', checksum].join('.'), [version, key.slice(0, -1) + 'B', checksum].join('.')]) {
    assert.equal(parseRecoverySecret(invalid), undefined)
  }
  for (let i = 0; i < backup.length; i++) {
    const changed = backup.slice(0, i) + (backup[i] === 'A' ? 'B' : 'A') + backup.slice(i + 1)
    assert.equal(parseRecoverySecret(changed), undefined)
  }
})

function snapshot(owners: OwnerId[], at: number, pending?: OwnerId, relay = 'relay'): SyncState {
  const id = createIdFromString<'SyncTransport'>(relay)
  const time = Millis.orThrow(at)
  return {
    transports: [{
      type: 'WebSocket', id, label: RelayUrl.orThrow('wss://relay.example/'),
      connection: { type: 'Open', openedAt: time, error: null },
    }],
    tenants: [{
      type: 'Active', name: testName,
      owners: owners.map(ownerId => ({
        type: 'Writable', ownerId,
        routes: [{
          ...ownerId === pending ? { type: 'Pending', failure: null, skippedError: null } : { type: 'Complete' },
          transportId: id, completeAt: time, lastSentAt: time, lastReceivedAt: time,
        }],
      })),
    }],
  }
}

test('logout needs a fresh relay confirmation for both private connections and workouts', async () => {
  const owners = [master, fitness]
  const ids = owners.map(owner => owner.id)
  const tick = Date.now() + 100_000
  const confirm = (reply: (owner: OwnerId) => SyncState[]) => {
    const state = createStore<SyncState | null>(snapshot(ids, tick))
    return confirmSync({
      name: testName,
      loadOwnerUsage: async () => ok({ storedBytes: NonNegativeInt.orThrow(1) }),
      requestSync: owner => reply(owner).forEach(state.set),
    }, state, owners, 20)
  }
  assert.equal(await confirm(() => [snapshot(ids, tick)]), false)
  assert.equal(await confirm(() => [snapshot(ids, tick, master.id), snapshot(ids, tick)]), false)
  assert.equal(await confirm(() => [snapshot(ids, tick, fitness.id), snapshot(ids, tick)]), false)
  assert.equal(await confirm(id => [snapshot(ids, tick, id, 'other'), snapshot(ids, tick)]), false)
  assert.equal(await confirm(id => [snapshot(ids, tick, id), snapshot(ids, tick)]), true)
  assert.equal(await confirm(() => [snapshot(ids, 1)]), true)
})

function pair(a: number, b: number): SyncState {
  const ids = [master.id, fitness.id]
  const first = snapshot(ids, a)
  const second = snapshot(ids, b, undefined, 'second')
  return {
    transports: [...first.transports, ...second.transports],
    tenants: [{
      type: 'Active', name: testName,
      owners: ids.map(ownerId => ({
        type: 'Writable', ownerId, routes: [a, b].map((time, index) => ({
          type: 'Complete', transportId: [first, second][index].transports[0].id,
          completeAt: Millis.orThrow(time), lastSentAt: Millis.orThrow(time), lastReceivedAt: Millis.orThrow(time),
        })),
      })),
    }],
  }
}

test('deletion pulls both owners even on a fresh device and waits for both relays', async () => {
  const owners = [master, fitness]
  const ids = owners.map(owner => owner.id)
  for (const second of [1, 2]) {
    const state = createStore<SyncState | null>(pair(1, 1))
    const requested: OwnerId[] = []
    const result = await confirmSync({
      name: testName,
      loadOwnerUsage: async () => ok(null),
      requestSync(id) {
        requested.push(id)
        if (id === fitness.id) state.set(pair(2, second))
      },
    }, state, owners, 30, 2)
    assert.deepEqual(requested, ids)
    assert.equal(result, second === 2)
  }
})

test('recovery deletion needs a synced profile and revokes assistants before writing', async () => {
  let round = 1
  const state = createStore<SyncState | null>(pair(round, round))
  const rows = new Map<string, Row[]>()
  const writes: string[] = []
  const db = {
    name: testName, appOwner: master, devicePersistence: Promise.resolve('NotPersisted'),
    useOwner: () => () => {},
    requestSync() { round++; state.set(pair(round, round)) },
    loadQuery: async (query: string) => rows.get(query) ?? [],
    getMutationSize: () => 1,
    upsert(table: keyof typeof schema, row: Row, { onSuccess }: { onSuccess: () => void }) {
      if (table === '_alerts') assert.fail('Recovery deletion must not write device-local alert settings')
      writes.push(table)
      rows.set(queries[table], [row])
      onSuccess()
      return { id: row.id }
    },
  } as unknown as AppOwnerEvolu<typeof schema>
  const profile = profileData(db, state)
  const queries = { fitness: profile.data, nutrition: profile.nutrition, connection: profile.privateData, membership: profile.membership }
  await assert.rejects(profile.clearAccount(() => assert.fail()), /No synced profile/)
  rows.set(profile.data, [{ id: createIdFromString('workout'), payload: 'workout' }])
  rows.set(profile.nutrition, [{ id: createIdFromString('dinner'), payload: 'dinner' }])
  rows.set(profile.privateData, [{ id: createIdFromString('assistant'), payload: '{"id":"assistant"}' }])
  await assert.rejects(profile.clearAccount(async () => { throw new Error() }), /disconnect/)
  assert.deepEqual(writes, [])
  await profile.clearAccount(async link => {
    assert.equal(link.id, 'assistant')
    assert.deepEqual(writes, [])
  })
  assert.deepEqual(writes, ['fitness', 'nutrition', 'connection', 'membership'])
  assert.deepEqual(rows.get(profile.nutrition), [{ id: createIdFromString('dinner'), payload: '' }])
  assert.deepEqual(rows.get(profile.membership), [{ id: membershipId, payload: 'deleted' }])
})

test('an account with only food is recognized, and deletion fails while food comes back', async () => {
  let round = 1
  const state = createStore<SyncState | null>(pair(round, round))
  const food = [{ id: createIdFromString('dinner'), payload: 'dinner' }]
  const db = {
    name: testName, appOwner: master, devicePersistence: Promise.resolve('NotPersisted'),
    useOwner: () => () => {},
    requestSync() { round++; state.set(pair(round, round)) },
    loadQuery: async (query: string) => query === profile.nutrition ? food : [],
    getMutationSize: () => 1,
    upsert(table: keyof typeof schema, _: Row, { onSuccess }: { onSuccess: () => void }) {
      assert.equal(table, 'nutrition')
      onSuccess()
    },
  } as unknown as AppOwnerEvolu<typeof schema>
  const profile = profileData(db, state)
  await assert.rejects(profile.clearAccount(() => assert.fail()), /Deletion is incomplete/)
})

test('removing an owner releases a pending lock and skips queued work on the disposed database', { timeout: 1000 }, async () => {
  const locks = testCreateLockManager()
  const expected = { id: master.id }
  const current = createStore<typeof expected | null>(expected)
  const started = Promise.withResolvers<void>()
  const request = (task: () => Promise<void>) =>
    locks.request('profile', () => whileCurrent(current, expected, task))
  const pending = request(() => new Promise(() => started.resolve()))
  await started.promise
  const queued = request(() => assert.fail('Unexpected write'))
  const next = locks.request('profile', () => 'available')
  const checked = Promise.all([assert.rejects(pending, /Account closed/), assert.rejects(queued, /Account closed/)])
  current.set(null)
  await checked
  assert.equal(await next, 'available')
})

test('a concurrent logout succeeds if another tab already closed the account', { timeout: 1000 }, async () => {
  const current = createStore<typeof master | null>(master)
  const unexpected = () => assert.fail('Unexpected database access')
  const syncing = logoutIfCurrent(current, master, () => new Promise(() => {}), unexpected)
  current.set(null)
  await syncing
  await logoutIfCurrent(current, master, unexpected, unexpected)
})

test('logout still reports real sync and removal failures', async () => {
  const current = createStore<typeof master | null>(master)
  const fail = async () => { throw new Error('Account closed.') }
  await assert.rejects(logoutIfCurrent(current, master, fail, () => assert.fail()), /Account closed/)
  await assert.rejects(logoutIfCurrent(current, master, async () => {}, fail), /Account closed/)
})

test('empty owners can be removed offline', async () => {
  assert.equal(await confirmSync({
    name: testName,
    loadOwnerUsage: async () => ok(null),
    requestSync: () => assert.fail('Unexpected sync request'),
  }, createStore(null), [master, fitness]), true)
})

test('only removal of the active owner logs out subscribers, including late subscribers', () => {
  const current = { id: master.id, name: null, lastOpenedAt: null }
  const other = { ...current, id: fitness.id }
  const owners = createStore([current, other])
  let notifications = 0
  const notify = () => { notifications++ }
  const stop = onOwnerRemoved(owners, current.id, notify)
  stop()
  onOwnerRemoved(owners, current.id, notify)
  owners.set([current])
  assert.equal(notifications, 0)
  owners.set([other])
  assert.equal(notifications, 1)
  onOwnerRemoved(owners, current.id, notify)
  owners.set([])
  assert.equal(notifications, 2)
})
