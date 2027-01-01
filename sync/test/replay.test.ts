import assert from 'node:assert/strict'
import test from 'node:test'
import {
  Millis, createRandomBytes, createSharedOwner, createXChaCha20Poly1305, testOwnerSecret,
} from '@evolu/common'
import {
  DbChange, createTimestamp, defaultTimestampMaxDrift, encodeAndEncryptDbChange, maxCounter,
} from '@evolu/common/local-first'
import { emptyRecord, type FoodEntry } from '../../shared/types.ts'
import { changes, nutritionRows, recordRows, type Row } from '../rows.ts'
import { replay } from '../relay.ts'

const owner = createSharedOwner(testOwnerSecret)
const now = Millis.orThrow(Date.now())
const encode = encodeAndEncryptDbChange({
  randomBytes: createRandomBytes(),
  xChaCha20Poly1305: createXChaCha20Poly1305(),
})

function message(table: string, { id, payload }: Row, millis = now, counter?: typeof maxCounter) {
  const timestamp = createTimestamp({ millis, counter })
  const change = DbChange.orThrow({ table, id, values: { payload }, isInsert: true, isDelete: false })
  return { timestamp, change: encode({ timestamp, change }, owner.encryptionKey) }
}

function goals(value: string, millis = now, counter?: typeof maxCounter) {
  const [row] = changes(new Map(), recordRows({ ...emptyRecord(), goals: value }))
  return message('fitness', row, millis, counter)
}

test('a corrupt ciphertext cannot mask another relay’s authenticated change', () => {
  const good = new Map([['same', goals('valid')]])
  const bad = goals('corrupt')
  bad.change[0] ^= 1
  const damaged = new Map([['same', bad]])
  for (const logs of [[good, damaged], [damaged, good]]) {
    assert.equal(replay(owner, logs, now).record.goals, 'valid')
  }
  assert.throws(() => replay(owner, [damaged, new Map()], now), /No verifiable/)
})

test('remote drift stays invisible until the allowed clock window', () => {
  const future = Millis.orThrow(now + defaultTimestampMaxDrift + 1)
  const log = new Map([['past', goals('first')], ['future', goals('later', future)]])
  assert.equal(replay(owner, [log], now).record.goals, 'first')
  assert.equal(replay(owner, [log], Millis.orThrow(now + 1)).record.goals, 'later')
})

test('local clock rollover retains the accepted change and advances the logical timestamp', () => {
  const limit = Millis.orThrow(now + defaultTimestampMaxDrift)
  const { clock, record } = replay(owner, [new Map([['end', goals('ok', limit, maxCounter)]])], now)
  assert.equal(record.goals, 'ok')
  assert.equal(clock.millis, limit + 1)
})

test('food is read beside workouts, and an equal row ID in both tables stays separate', () => {
  const [goal] = changes(new Map(), recordRows({ ...emptyRecord(), goals: 'valid' }))
  const soup: FoodEntry = { id: 'f1', version: 1, eatenAt: '2026-01-05T12:00:00+01:00', name: 'Soup' }
  const [food] = changes(new Map(), nutritionRows({ ...emptyRecord(), food: [soup] }))
  const log = new Map([
    ['goal', message('fitness', goal)],
    ['food', message('nutrition', food, Millis.orThrow(now + 1))],
    ['same id', message('nutrition', { id: goal.id, payload: '' }, Millis.orThrow(now + 2))],
  ])
  assert.deepEqual(replay(owner, [log], now).record, { ...emptyRecord(), goals: 'valid', food: [soup] })
})
