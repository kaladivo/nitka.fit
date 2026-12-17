import assert from 'node:assert/strict'
import test from 'node:test'
import {
  Millis, createOwnerSecret, createRandomBytes, createRun, createSharedOwner,
  createSharedReadonlyOwner, ownerIdToOwnerIdBytes, uint8ArrayToBase64Url,
} from '@evolu/common'
import {
  DbChange, applyProtocolMessageAsRelay, createTimestamp, encodeAndEncryptDbChange,
} from '@evolu/common/local-first'
import { memoryStorage } from '../memory.ts'
import { deps, replay } from '../relay.ts'
import { changes, recordRows } from '../rows.ts'
import { emptyRecord } from '../../shared/types.ts'
import { isViewerKey, readEvolu, readPages } from '../reader.ts'
import { withRecord } from '../server.ts'
import { parseViewerKey, viewerKey } from '../viewerKey.ts'

const secret = createOwnerSecret({ randomBytes: createRandomBytes() })
const owner = createSharedOwner(secret)
const key = viewerKey(owner)

test('a viewer key contains only the shared owner ID and encryption key', () => {
  assert.ok(isViewerKey(' ' + key + '\n'))
  assert.deepEqual(parseViewerKey(key), createSharedReadonlyOwner(owner))
  assert.equal(key.includes(uint8ArrayToBase64Url(owner.writeKey)), false)
  assert.equal(key.includes(uint8ArrayToBase64Url(secret)), false)
})

test('incomplete, noncanonical and write credentials fail before sync', async () => {
  for (const invalid of ['', key + '.', key.slice(0, -1), key.slice(0, -1) + 'B', key.replace(owner.id, 'x'),
    key.replace('v1', 'v2'), uint8ArrayToBase64Url(secret), 'word '.repeat(24)]) {
    assert.equal(isViewerKey(invalid), false)
    await assert.rejects(readEvolu(invalid), /Invalid viewer key/)
  }
})

test('pulls history larger than a relay frame without writes or write credentials', async () => {
  const { storage } = memoryStorage()
  await using run = createRun({
    storage: {
      ...storage,
      validateWriteKey() { throw new Error('Unexpected write key') },
      writeMessages() { throw new Error('Unexpected write') },
    },
  })
  const now = Millis.orThrow(Date.now())
  const message = (i: number) => {
    const timestamp = createTimestamp({ millis: Millis.orThrow(now - 2 + i) })
    const record = { ...emptyRecord(), goals: String(i).repeat(540_000) }
    const [{ id, payload }] = changes(new Map(), recordRows(record))
    const change = DbChange.orThrow({ table: 'fitness', id, values: { payload }, isInsert: true, isDelete: false })
    return { timestamp, change: encodeAndEncryptDbChange(deps)({ timestamp, change }, owner.encryptionKey) }
  }
  await run.orThrow(storage.writeMessages(ownerIdToOwnerIdBytes(owner.id), [message(1), message(2)]))
  let pulls = 0
  const log = await readPages(owner.id, async request => {
    assert.ok(++pulls <= 3)
    const result = await run.orThrow(applyProtocolMessageAsRelay(request))
    return result.message
  })
  assert.equal(pulls, 3)
  assert.equal(log.size, 2)
  assert.equal(replay(owner, [log], now).record.goals[0], '2')
})

test('a new viewer opens a snapshot from live relays and sees edits on the next pull', {
  skip: process.env.NITKA_LIVE_SYNC !== '1',
}, async () => {
  const credential = uint8ArrayToBase64Url(secret)
  await withRecord(credential, async record => {
    record.profile = 'Synthetic'
    record.goals = 'Test'
  })
  const before = await readEvolu(key)
  assert.deepEqual(before, { ...emptyRecord(), profile: 'Synthetic', goals: 'Test' })
  await withRecord(credential, async record => {
    record.profile = 'Updated'
    record.goals = ''
  })
  assert.deepEqual(await readEvolu(key), { ...emptyRecord(), profile: 'Updated' })
  assert.equal(before.profile, 'Synthetic')
})
