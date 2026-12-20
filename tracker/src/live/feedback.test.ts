import { expect, test } from 'bun:test'
import type { Activity } from '../../../shared/types'
import { applyControl, workoutCard } from './activity'
import { completionCue, restAgain } from './feedback'
import { toggleTimer, type LiveSession } from './model'

const now = Date.parse('2026-03-01T10:00:00Z')
const activity: Activity = { id: 'm', activity: 'meditation', date: '2026-03-01', targetMinutes: 5 }
const session: LiveSession = { version: 1, id: 's', status: 'in_progress', activity: 'meditation', nitkaLive: { since: now } }

test('a confirmed meditation rings only for early or untimed finishes', () => {
  const end = now + 300000
  expect(completionCue(activity, session, end)).toBeUndefined()
  expect(completionCue(activity, toggleTimer(session, end), end + 1000)).toBeUndefined()
  expect(completionCue(activity, toggleTimer(session, end - 1), end + 1000)).toBe('bell')
  expect(completionCue({ ...activity, targetMinutes: undefined }, session, end)).toBe('bell')
  expect(completionCue({ ...activity, activity: 'run' }, { ...session, activity: 'run' }, end)).toBe('finish')
})

test('the notification action starts a new rest only for the current expired deadline', () => {
  const plan = { ...activity, activity: 'strength', exercises: [{ name: 'Bench press', sets: 2, reps: 8, restSec: 60 }] }
  const workout = { activity: plan, session: { ...session, activity: 'strength' }, history: {} }
  const first = applyControl(workout, 'log', 'first', now + 1400)!
  const due = now + 61000
  const rest = { ...workout, session: first }
  expect(restAgain(plan, first, due, due - 1)).toBeUndefined()
  for (const action of ['skip', 'pause', 'extend', 'undo']) {
    const changed = applyControl(rest, action, action, due - 1000)!
    expect(restAgain(plan, changed, due, due + 100)).toBeUndefined()
  }
  const again = restAgain(plan, first, due, due + 4000)!
  expect(again.nitkaLive).toMatchObject({ restStart: 65, restEnd: 80 })
  expect(restAgain(plan, again, due, due + 30000)).toBeUndefined()
  const last = applyControl(rest, 'log', 'last', due + 1000)!
  expect(workoutCard({ ...workout, session: last }, due + 1000).rest).toBeUndefined()
  expect(restAgain(plan, last, now + 122000, now + 123000)).toBeUndefined()
})
