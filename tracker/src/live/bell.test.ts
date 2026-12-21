import { expect, test } from 'bun:test'
import type { Activity } from '../../../shared/types'
import { meditationBells } from './bell'
import type { LiveSession } from './model'

const activity: Activity = { id: 'm', activity: 'meditation', date: '2026-12-17', targetMinutes: 5 }
const session: LiveSession = { version: 1, id: 's', activity: 'meditation', status: 'in_progress', nitkaLive: { since: Date.now() } }
const elapsed = { ...session, durationSeconds: 300 }
const paused = { ...session, nitkaLive: { since: null } }
const entry = (session: LiveSession) => ({ session, activity, date: activity.date })

function fixture() {
  const events: string[] = []
  const bells = meditationBells(() => {
    events.push('prepare')
    return {
      close() { events.push('close') },
      ring() { events.push('ring') },
    }
  })
  return { bells, events }
}

test('meditation rings once at zero, even across sync, reopening and completion', () => {
  const { bells, events } = fixture()
  bells.open(activity, session)
  bells.sync([entry(session)])
  bells.sync([entry(elapsed)])
  bells.open(activity, elapsed)
  bells.complete(session.id)
  expect(events).toEqual(['prepare', 'ring'])
})

test('paused and discarded sessions release audio without ringing', () => {
  const { bells, events } = fixture()
  bells.open(activity, session)
  bells.sync([entry(paused)])
  bells.open(activity, session)
  bells.sync([])
  bells.complete(session.id)
  expect(events).toEqual(['prepare', 'close', 'prepare', 'close'])
})

test('a later sitting rings once when the combined practice reaches the goal', () => {
  const { bells, events } = fixture()
  bells.open(activity, session, 240)
  const next = { ...session, durationSeconds: 60 }
  bells.sync([{ ...entry(next), meditation: { seconds: 240, target: 300, latest: next } }])
  bells.open(activity, next, 240)
  expect(events).toEqual(['prepare', 'ring'])
})

test('synced sessions in other tabs, past timers and other activities stay silent', () => {
  const { bells, events } = fixture()
  bells.sync([entry(session)])
  bells.open({ ...activity, activity: 'running' }, session)
  bells.open(activity, elapsed)
  bells.complete(session.id)
  expect(events).toEqual([])
})

test('reopening a paused timer past its goal never repeats the bell', () => {
  const { bells, events } = fixture()
  bells.open(activity, { ...paused, durationSeconds: 300 })
  bells.complete(session.id)
  expect(events).toEqual([])
})

test('an audio error cannot stop completion', () => {
  let closed = false
  const bells = meditationBells(() => ({
    ring() { throw new Error('Audio interrupted') },
    close() { closed = true },
  }))
  bells.open({ ...activity, targetMinutes: undefined }, paused)
  bells.complete(session.id)
  expect(closed).toBe(true)
})
