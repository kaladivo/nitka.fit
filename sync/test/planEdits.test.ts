import assert from 'node:assert/strict'
import test from 'node:test'
import { createRun, createSharedOwner, Millis, testOwnerSecret, uint8ArrayToBase64Url } from '@evolu/common'
import { applyProtocolMessageAsRelay, type RelayStorage } from '@evolu/common/local-first'
import type { PlanEdit } from '../../shared/planChanges.ts'
import { emptyRecord, type Meal, type Plan } from '../../shared/types.ts'
import { changes, planWrites, readRecord, recordRows } from '../rows.ts'
import { memoryStorage } from '../memory.ts'
import { replay } from '../relay.ts'
import { withRecord } from '../server.ts'

const friday = { id: 'run', date: '2026-06-19', activity: 'running', targetKm: 5 }
const lift = { id: 'gym', date: '2026-06-21', activity: 'strength', exercises: [{ name: 'Bench press', sets: 3, reps: 8 }] }
const week: Plan = { id: 'w1', version: 1, weekStart: '2026-06-15', activities: [friday, lift] }
const rows = (plans: Plan[]) => recordRows({ ...emptyRecord(), plans })
function write(previous: Plan[], next: Plan[], history: PlanEdit[], event?: string) {
  const update = changes(rows(previous), rows(next))
  const edited = planWrites(update, previous, next, history, event ? { event, actor: 'assistant', at: Date.now() } : undefined)
  const edits: PlanEdit[] = []
  const record = readRecord(update, edits)
  assert.deepEqual(record, readRecord(update))
  assert.ok(!JSON.stringify(record).includes('assistant'))
  return { edits, edited }
}

test('multiple calls on a week retain authorship and local edits clear only replaced activities', () => {
  const moved = { ...friday, date: '2026-06-20' }
  const first = { ...week, activities: [moved, lift] }
  const one = write([week], [first], [], 'move')
  assert.ok(one.edited)
  assert.equal(one.edits[0].before?.date, friday.date)
  const second = { ...week, activities: [moved, { ...lift, exercises: [{ name: 'Bench press', sets: 4, reps: 6 }] }] }
  const two = write([first], [second], one.edits, 'sets')
  assert.deepEqual(two.edits.map(e => e.event), ['move', 'sets'])
  assert.deepEqual(two.edits[1].before?.exercises, ['Bench press · 3 × 8 reps'])
  assert.equal(write([second], [second], two.edits, 'retry').edited, false)
  const personal = write([second], [first], two.edits)
  assert.equal(personal.edited, false)
  assert.deepEqual(personal.edits, one.edits)
})

test('cross-week moves are one event and an actual removal is distinguishable', () => {
  const source = { ...week, activities: [lift] }
  const target = { ...week, id: 'w2', weekStart: '2026-06-22', activities: [{ ...friday, date: '2026-06-23' }] }
  const moved = write([week], [source, target], [], 'cross')
  assert.equal(moved.edits.length, 1)
  assert.equal(moved.edits[0].before?.date, friday.date)
  assert.equal(moved.edits[0].removed, false)
  assert.equal(write([week], [source], [], 'remove').edits[0].removed, true)
})

test('only acknowledged edits trigger a push, and the encrypted edit survives relay replay', async t => {
  const { storage, messages } = memoryStorage()
  const relay: RelayStorage = {
    ...storage, validateWriteKey: () => true,
    writeMessages: (owner, _, batch) => storage.writeMessages(owner, batch),
  }
  await using run = createRun({ storage: relay })
  let acknowledged = Infinity
  class LocalRelay {
    static OPEN = 1
    readyState = 1
    onopen?: () => void
    onerror?: () => void
    onmessage?: (event: { data: ArrayBuffer }) => void
    constructor() { queueMicrotask(() => this.onopen?.()) }
    close() {}
    async send(bytes: Uint8Array) {
      const { message } = await run.orThrow(applyProtocolMessageAsRelay(bytes))
      if (messages.size > acknowledged) return this.onerror?.()
      this.onmessage?.({ data: message.slice().buffer })
    }
  }
  const original = globalThis.WebSocket
  t.after(() => { globalThis.WebSocket = original })
  Object.assign(globalThis, { WebSocket: LocalRelay })
  const credential = uint8ArrayToBase64Url(testOwnerSecret)
  const sent: string[] = []
  const source = { actor: 'a', onChange: (event: string) => sent.push(event) }
  const meal: Meal = { id: 'p1', version: 1, date: '2026-06-16', name: 'Soup', proposed: true }
  await withRecord(credential, async record => {
    record.plans.push(week)
    record.meals.push(meal)
  })
  const move = () => withRecord(credential, async record => {
    record.plans[0].activities[0].date = '2026-06-20'
  }, source)
  await move()
  await move()
  assert.equal(sent.length, 1)
  const snapshot = replay(createSharedOwner(testOwnerSecret), [messages, messages], Millis.orThrow(Date.now()))
  assert.deepEqual(snapshot.record.meals, [meal])
  assert.equal(snapshot.edits[0].event, sent[0])
  assert.equal(snapshot.edits[0].actor, 'a')
  assert.equal(snapshot.edits[0].before?.date, '2026-06-19')
  acknowledged = messages.size
  await assert.rejects(withRecord(credential, async record => {
    record.plans[0].activities[1].exercises![0].sets = 4
  }, source))
  assert.ok(messages.size > acknowledged)
  assert.equal(sent.length, 1)
})
