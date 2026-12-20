import { expect, test } from 'bun:test'
import { emptyRecord, type Session } from '../../shared/types'
import { HealthExports, preview, type HealthDevice } from './health'

const access = { available: true, workouts: true, distance: true, mindful: true }
const run: Session = {
  id: 'one', version: 1, activity: 'running', status: 'completed', startedAt: '2025-03-02T18:00:00+01:00',
  durationSeconds: 1800, distanceKm: 5, notes: 'Private note', avgHr: 130, rpe: 4,
}
const start = Date.parse(run.startedAt!)
const entry = { activity: 'running', start, end: start + 1800000, km: 5 } as const

function fixture() {
  const record = { ...emptyRecord(), sessions: [run] }
  const store = { snapshot: () => record, accountId: 'account', deleted: false }
  let file: string | null = null
  const calls: string[][] = []
  const device: HealthDevice = {
    access: () => access, request: async () => {},
    load: () => file, persist: value => { file = value },
    async save(key, json) { calls.push([key, json]) },
  }
  const open = () => new HealthExports(device, store, () => {})
  const health = open()
  const finish = () => health.finish(run, preview(run, access))
  return { health, device, calls, record, store, open, finish }
}

test('permission combinations never create standalone distance, synthetic readings or a second mindfulness workout', () => {
  for (const workouts of [true, false]) for (const distance of [true, false]) for (const mindful of [true, false]) {
    const permissions = { ...access, workouts, distance, mindful }
    for (const activity of ['running', 'walking', 'strength', 'meditation'] as const) {
      const result = preview({ ...run, activity }, permissions)
      if (activity === 'meditation' ? !mindful : !workouts) expect(result).toHaveProperty('reason')
      else expect(result).toEqual({ entry: { ...entry, activity, km: distance && ['running', 'walking'].includes(activity) ? 5 : undefined } })
    }
  }
})

test('unknown, invalid, zero and future intervals are never sent', () => {
  for (const changes of [{ activity: 'custom' }, { startedAt: undefined }, { startedAt: 'invalid' },
    { durationSeconds: 0 }, { durationSeconds: 0.1 }, { durationSeconds: -2 }, { durationSeconds: 1801 }]) {
    expect(preview({ ...run, ...changes }, access, entry.end)).toHaveProperty('reason')
  }
})

test('only explicit completion exports, with one immutable receipt outside the shared record', async () => {
  const { health, calls, record, finish, open, device } = fixture()
  await finish()
  await health.connect()
  health.refresh()
  await health.finish({ ...run, status: 'in_progress' }, preview(run, access))
  expect(calls).toHaveLength(0)
  await Promise.all([finish(), finish()])
  record.sessions[0] = { ...run, durationSeconds: 1 }
  const reopened = open()
  reopened.refresh()
  await reopened.finish(record.sessions[0], preview(record.sessions[0], access))
  expect(calls).toEqual([[JSON.stringify(['account', 'one']), JSON.stringify(entry)]])
  expect(reopened.receipts.get(run.id)).toEqual({ status: 'saved', entry })
  expect(device.load()).not.toContain('Private note')
  expect(record.sessions[0]).toEqual({ ...run, durationSeconds: 1 })
})

test('an unchecked export stays skipped and cannot be retried', async () => {
  const { health, calls, open } = fixture()
  await health.connect()
  await health.finish(run, { reason: 'Skipped' })
  await open().retry(run.id)
  expect(calls).toHaveLength(0)
})

test('failed exports persist before writing and only retry manually with the same identity and payload', async () => {
  const { health, calls, device, open, finish } = fixture()
  await health.connect()
  const save = device.save
  device.save = async (...args) => {
    await save(...args)
    throw new Error('interrupted')
  }
  await finish()
  const reopened = open()
  expect(reopened.receipts.get(run.id)?.status).toBe('pending')
  reopened.refresh()
  expect(calls).toHaveLength(1)
  device.save = save
  await Promise.all([reopened.retry(run.id), reopened.retry(run.id)])
  expect(calls).toHaveLength(2)
  expect(calls[0]).toEqual(calls[1])
  expect(open().receipts.get(run.id)?.status).toBe('saved')
})

test('stale or revoked attempts cannot be replayed after reconnect or a different login', async () => {
  for (const event of ['change', 'remove', 'revoke', 'disconnect', 'logout', 'switch', 'delete']) {
    const { health, calls, device, open, finish, store, record } = fixture()
    await health.connect()
    const save = device.save
    device.save = async () => { throw new Error('interrupted') }
    await finish()
    device.save = save
    if (event === 'change') record.sessions[0] = { ...run, distanceKm: 2 }
    if (event === 'remove') record.sessions = []
    if (event === 'revoke') device.access = () => ({ ...access, distance: false })
    if (event === 'disconnect') health.disconnect()
    if (event === 'logout') health.clear()
    if (event === 'switch') store.accountId = 'other'
    if (event === 'delete') store.deleted = true
    const reopened = open()
    reopened.refresh()
    if (['logout', 'disconnect', 'switch'].includes(event)) expect(reopened.connected).toBeFalse()
    device.access = () => access
    await reopened.connect()
    await reopened.retry(run.id)
    expect(calls).toHaveLength(0)
  }
})

test('no write without a durable pending attempt and no late callback after logout', async () => {
  const { health, calls, device, open, finish } = fixture()
  await health.connect()
  const persist = device.persist
  device.persist = () => { throw new Error('device locked') }
  await finish()
  expect(calls).toHaveLength(0)
  device.persist = persist
  const saving = health.retry(run.id)
  health.clear()
  await saving
  expect(open().connected).toBeFalse()
  expect(device.load()).toBeNull()
})

test('locked startup preserves unread receipts and recovers on foreground', async () => {
  const { health, device, open, finish } = fixture()
  await health.connect()
  await finish()
  const load = device.load
  const original = load()
  device.load = () => { throw new Error('locked') }
  const locked = open()
  await locked.connect()
  expect(locked.connected).toBeFalse()
  expect(load()).toBe(original)
  device.load = load
  locked.refresh()
  expect(locked.error).toBe('')
  expect(locked.connected).toBeTrue()
  expect(locked.receipts.get(run.id)?.status).toBe('saved')
})

test('failed disconnect keeps the durable setting and the pending attempt visible', async () => {
  const { health, device, open, finish } = fixture()
  await health.connect()
  device.save = async () => { throw new Error('interrupted') }
  await finish()
  device.persist = () => { throw new Error('locked') }
  health.disconnect()
  expect(health.error).not.toBe('')
  expect(health.connected).toBeTrue()
  expect(health.receipts.get(run.id)?.status).toBe('pending')
  expect(health.receipts).toEqual(open().receipts)
})

test('logout deactivates exporting even if the device cannot delete local state', async () => {
  const { health, device, finish, calls } = fixture()
  await health.connect()
  device.persist = () => { throw new Error('locked') }
  expect(() => health.clear()).not.toThrow()
  await finish()
  expect(health.connected).toBeFalse()
  expect(calls).toHaveLength(0)
})

test('an interrupted receipt write leaves the same pending export on disk and in memory', async () => {
  const { health, device, open, finish, calls } = fixture()
  await health.connect()
  const persist = device.persist
  device.persist = value => {
    if (calls.length) throw new Error('locked')
    persist(value)
  }
  await finish()
  expect(health.receipts.get(run.id)?.status).toBe('pending')
  expect(health.receipts).toEqual(open().receipts)
  device.persist = persist
  await health.retry(run.id)
  expect(calls[1]).toEqual(calls[0])
  expect(open().receipts.get(run.id)?.status).toBe('saved')
})
