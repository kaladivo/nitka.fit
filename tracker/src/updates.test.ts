import { expect, test } from 'bun:test'
import { type Update, updateAction, watchUpdates } from './updates'

function worker() {
  return Object.assign(new EventTarget(), { postMessage() {} })
}
type Worker = ReturnType<typeof worker>

async function monitor(controller: Worker | null, waiting: Worker | null = null, offline = false) {
  const page = Object.assign(new EventTarget(), { hidden: false })
  const browser = new EventTarget()
  const updates: Update[] = []
  let checks = 0
  let failures = 0
  const registration = Object.assign(new EventTarget(), {
    installing: null as Worker | null, waiting,
    async update() {
      if (++checks === 1) throw new Error('Offline')
    },
  })
  const workers = Object.assign(new EventTarget(), {
    controller,
    async register() {
      if (offline) throw new Error('Offline')
      return registration
    },
    getRegistration: async () => registration,
  })
  const stop = watchUpdates(workers, page, browser, update => updates.push(update), () => { failures++ })
  await new Promise(resolve => setTimeout(resolve, 0))
  return {
    registration, stop, updates, page, browser,
    get checks() { return checks },
    get failures() { return failures },
    claim(next: Worker) {
      registration.waiting = null
      workers.controller = next
      workers.dispatchEvent(new Event('controllerchange'))
    },
  }
}

test('an installed app can reopen offline and check again on reconnect', async () => {
  const app = await monitor(worker(), null, true)
  expect(app.failures).toBe(0)
  app.browser.dispatchEvent(new Event('online'))
  expect(app.checks).toBe(2)
  app.stop()
  const fresh = await monitor(null, null, true)
  expect(fresh.failures).toBe(1)
  fresh.stop()
})

test('first install makes no reload request, subsequent controller changes request one', async () => {
  const app = await monitor(null)
  const first = worker()
  app.claim(first)
  expect(app.updates).toEqual([])
  const next = worker()
  app.claim(next)
  app.claim(next)
  expect(app.updates).toEqual(['reload'])
  app.stop()
  app.claim(worker())
  expect(app.updates).toEqual(['reload'])
})

test('updates waiting at startup and newly installed workers are reported before activation', async () => {
  const waiting = worker()
  const app = await monitor(worker(), waiting)
  expect(app.updates[0]).toBe(waiting)
  app.claim(waiting)
  const next = worker()
  app.registration.installing = next
  app.registration.dispatchEvent(new Event('updatefound'))
  expect(app.updates).toHaveLength(2)
  app.registration.installing = null
  app.registration.waiting = next
  next.dispatchEvent(new Event('statechange'))
  expect(app.updates[2]).toBe(next)
  app.stop()
})

test('offline checks retry on reconnect and visible return, with cleanup on unmount', async () => {
  const app = await monitor(worker())
  expect(app.checks).toBe(1)
  expect(app.failures).toBe(0)
  app.browser.dispatchEvent(new Event('online'))
  app.browser.dispatchEvent(new Event('focus'))
  expect(app.checks).toBe(2)
  await Promise.resolve()
  app.page.hidden = true
  app.page.dispatchEvent(new Event('visibilitychange'))
  expect(app.checks).toBe(2)
  app.page.hidden = false
  app.page.dispatchEvent(new Event('visibilitychange'))
  expect(app.checks).toBe(3)
  await Promise.resolve()
  app.browser.dispatchEvent(new Event('focus'))
  expect(app.checks).toBe(4)
  app.stop()
  await Promise.resolve()
  app.browser.dispatchEvent(new Event('online'))
  expect(app.checks).toBe(4)
})

test('neither a waiting worker nor another tab can force an update during a session or save', () => {
  const sessions = [{ status: 'completed' }, { status: 'in_progress' }] as const
  for (const update of [worker(), 'reload'] as const) {
    expect(updateAction(update, [...sessions], false)).toBe('defer')
    expect(updateAction(update, [...sessions], true)).toBe('defer')
    expect(updateAction(update, [sessions[0]], false)).toBeUndefined()
    expect(updateAction(update, [sessions[0]], true)).toBe(update)
  }
  expect(updateAction(undefined, [...sessions], true)).toBeUndefined()
})
