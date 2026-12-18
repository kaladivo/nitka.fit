import { expect, test } from 'bun:test'
import { takeExerciseLink } from './platform'
import { navigation } from './navigation'

function browser() {
  const events = new EventTarget()
  const entries: unknown[] = [null]
  let index = 0
  const history = {
    replaceState(state: unknown) { entries[index] = state },
    pushState(state: unknown) { entries.splice(++index, Infinity, state) },
    go(delta = 0) {
      if (!(index + delta in entries)) return
      index += delta
      events.dispatchEvent(Object.assign(new Event('popstate'), { state: entries[index] }))
    },
  }
  return Object.assign(events, { entries, history })
}

test('browser and in-app navigation share one stack and branching drops the old forward path', () => {
  const page = browser()
  let route = 'Plan'
  const nav = navigation(route, next => { route = next }, page)
  nav.listen()
  nav.push('Record')
  nav.push('Private note')
  nav.push('Edit')
  expect(JSON.stringify(page.entries)).not.toContain('Private note')
  page.history.go(-1)
  expect(route).toBe('Private note')
  nav.back()
  expect(route).toBe('Record')
  page.history.go(1)
  expect(route).toBe('Private note')
  page.history.go(-2)
  expect(route).toBe('Plan')
  nav.push('Settings')
  page.history.go(1)
  expect(route).toBe('Settings')
  expect(page.entries).toHaveLength(2)
})

test('Back minimizes an active workout, dismisses a modal, and never replays a discarded session', () => {
  const page = browser()
  let route = 'Plan'
  const nav = navigation(route, next => { route = next }, page)
  nav.listen()
  nav.push('Preview')
  nav.replace('Live')
  page.history.go(-1)
  expect(route).toBe('Plan')
  page.history.go(1)
  expect(route).toBe('Live')
  nav.push('Finish')
  nav.push('Discard?')
  page.history.go(-1)
  expect(route).toBe('Finish')
  page.history.go(1)
  expect(route).toBe('Discard?')
  nav.finish(page => page === 'Plan')
  expect(route).toBe('Plan')
  page.history.go(3)
  expect(route).toBe('Plan')
})

test('a pending logout blocks Back and expired account entries never reopen old records', () => {
  const page = browser()
  let route = 'Plan'
  const nav = navigation(route, next => { route = next }, page)
  const stop = nav.listen()
  nav.push('Settings')
  nav.push('Logout')
  nav.lock(true)
  page.history.go(-1)
  expect(route).toBe('Logout')
  nav.lock(false)
  page.history.go(-1)
  expect(route).toBe('Settings')
  stop()
  const signedOut = navigation('Welcome', next => { route = next }, page)
  signedOut.listen()
  page.history.go(1)
  expect(route).toBe('Welcome')
  page.history.go(-2)
  expect(route).toBe('Welcome')
  signedOut.push('Log in')
  signedOut.back()
  expect(route).toBe('Welcome')
})

test('in-memory fallback works without browser APIs', () => {
  let route = 'Plan'
  const nav = navigation(route, next => { route = next })
  nav.listen()
  nav.push('Record')
  nav.push('History')
  nav.push('Measurement')
  nav.back()
  expect(route).toBe('History')
  nav.finish(page => page === 'Plan')
  expect(route).toBe('Plan')
})

test('exercise links are consumed before login without losing history state or other parameters', () => {
  const location = new URL('https://app.nitka.fit/?exercise=barbell-bench-press&lang=en#details')
  const history = {
    state: 'welcome',
    replaceState(state: unknown, _: string, url?: string | URL | null) {
      expect(state).toBe('welcome')
      location.href = String(url)
    },
  }
  expect(takeExerciseLink({ location, history })).toBe('barbell-bench-press')
  expect(location.href).toBe('https://app.nitka.fit/?lang=en#details')
  expect(takeExerciseLink({ location, history })).toBeNull()
  location.href = 'https://app.nitka.fit/approve?exercise=x'
  expect(takeExerciseLink({ location, history })).toBeNull()
  expect(location.search).toBe('?exercise=x')
})
