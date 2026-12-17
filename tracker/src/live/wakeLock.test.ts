import { expect, test } from 'bun:test'
import { keepScreenAwake } from './wakeLock'

function documentState(hidden = false) {
  const page = Object.assign(new EventTarget(), { hidden })
  return Object.assign(page, {
    hide(value: boolean) {
      page.hidden = value
      page.dispatchEvent(new Event('visibilitychange'))
    },
  })
}

test('only visible meditation holds a screen lock and cleanup stops further requests', async () => {
  const page = documentState(true)
  const events: string[] = []
  const stop = keepScreenAwake({
    async request(type) {
      events.push(type)
      return { async release() { events.push('release') } }
    },
  }, page)
  expect(events).toEqual([])
  page.hide(false)
  page.hide(false)
  expect(events).toEqual(['screen'])
  page.hide(true)
  await Bun.sleep(0)
  expect(events).toEqual(['screen', 'release'])
  page.hide(false)
  stop!()
  page.hide(true)
  page.hide(false)
  await Bun.sleep(0)
  expect(events).toEqual(['screen', 'release', 'screen', 'release'])
})

test('a late grant is released without touching a resumed session', async () => {
  const page = documentState()
  const pending = Promise.withResolvers<{ release(): Promise<void> }>()
  const released: string[] = []
  const stop = keepScreenAwake({ request: () => pending.promise }, page)
  stop!()
  const finish = keepScreenAwake({
    async request() { return { async release() { released.push('new') } } },
  }, page)
  pending.resolve({ async release() { released.push('old') } })
  await Bun.sleep(0)
  expect(released).toEqual(['old'])
  finish!()
  await Bun.sleep(0)
  expect(released).toEqual(['old', 'new'])
})

test('missing or denied locks leave the timer alone and retry on return', async () => {
  const page = documentState()
  expect(keepScreenAwake(undefined, page)).toBeUndefined()
  let requests = 0
  const stop = keepScreenAwake({
    async request() {
      if (++requests === 1) throw new Error('Denied')
      return { async release() { throw new Error('Already released') } }
    },
  }, page)
  await Bun.sleep(0)
  expect(requests).toBe(1)
  page.hide(true)
  page.hide(false)
  stop!()
  await Bun.sleep(0)
  expect(requests).toBe(2)
})
