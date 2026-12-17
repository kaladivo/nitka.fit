import assert from 'node:assert/strict'
import test from 'node:test'
import {
  Millis, NonNegativeInt, OwnerSecret, RelayUrl, createAppOwner, createIdFromString,
  createOwnerSecret, createRandomBytes, createSharedOwner, createSlip21, createStore,
  ok, ownerSecretToMnemonic, testAppOwner, testName, testOwnerSecret, uint8ArrayToBase64Url,
  type OwnerId, type SyncState,
} from '@evolu/common'
import { confirmSync, onOwnerRemoved } from '../logout.ts'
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
  for (const invalid of ['', version, backup + '.', backup.replace('v1', 'v2'), backup.slice(0, -1),
    [version, key + '=', checksum].join('.'), [version, key.slice(0, -1) + 'B', checksum].join('.')]) {
    assert.equal(parseRecoverySecret(invalid), undefined)
  }
  for (let i = 0; i < backup.length; i++) {
    const changed = backup.slice(0, i) + (backup[i] === 'A' ? 'B' : 'A') + backup.slice(i + 1)
    assert.equal(parseRecoverySecret(changed), undefined)
  }
})

function complete(owners: OwnerId[], at: number): SyncState {
  const id = createIdFromString<'SyncTransport'>('relay')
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
        routes: [{ type: 'Complete', transportId: id, completeAt: time, lastSentAt: time, lastReceivedAt: time }],
      })),
    }],
  }
}

test('logout needs a fresh relay confirmation for both private connections and workouts', async () => {
  const owners = [master, fitness]
  const ids = owners.map(owner => owner.id)
  const state = createStore<SyncState | null>(complete(ids, 1))
  const confirm = (ack: OwnerId[], at?: number) => confirmSync({
    name: testName,
    loadOwnerUsage: async () => ok({ storedBytes: NonNegativeInt.orThrow(1) }),
    requestSync: () => queueMicrotask(() => state.set(complete(ack, at ?? Date.now()))),
  }, state, owners, 20)
  assert.equal(await confirm(ids, 1), false)
  assert.equal(await confirm([master.id]), false)
  assert.equal(await confirm([fitness.id]), false)
  assert.equal(await confirm(ids), true)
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
