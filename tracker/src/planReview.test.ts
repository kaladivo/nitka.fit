import { expect, test } from 'bun:test'
import { summarize, type PlanEdit } from '../../shared/planChanges'
import { planReview } from './planReview'
import { schedule } from './record'

const run = { id: 'run', date: '2026-06-19', activity: 'running', targetKm: 5 }
const lift = { id: 'lift', date: '2026-06-21', activity: 'strength', exercises: [{ name: 'Bench press', sets: 3, reps: 8 }] }
const plans = schedule(schedule([], { ...run, date: '2026-06-20' }),
  { ...lift, exercises: [{ name: 'Bench press', sets: 4, reps: 6 }] })
const links = [{ id: 'a', name: 'ChatGPT', revokeKey: 'secret', createdAt: '' }]
const state = { since: 0, read: [] }
const moved = { event: 'move', actor: 'a', at: Date.now(), activityId: 'run', before: summarize(run), removed: false }
const sets = { ...moved, event: 'strength', activityId: 'lift', before: summarize(lift) }

test('shows only assistant changes, dismisses repeated events and skips pre-install history', () => {
  const edits = [moved, sets]
  const review = planReview(plans, edits, links, state)
  expect(review.map(item => item.actor)).toEqual(['ChatGPT', 'ChatGPT'])
  expect(review[0].lines[0]).toMatch(/Fri.*19.* → Sat.*20/)
  expect(review[1].lines).toEqual(['Bench press · 3 × 8 reps → 4 × 6 reps'])
  expect(planReview(plans, edits, links, { ...state, read: ['move', 'strength'] })).toEqual([])
  expect(planReview(plans, edits, links, { ...state, since: moved.at + 1 })).toEqual([])
  expect(planReview(plans, [], links, state)).toEqual([])
})

test('merges offline edits, hides reverts and removes the link for a deletion', () => {
  const friday = schedule([], run)
  const later: PlanEdit = { ...moved, event: 'undo', at: moved.at + 1, before: summarize({ ...run, date: '2026-06-20' }) }
  expect(planReview(friday, [later, moved], links, state)).toEqual([])
  expect(planReview(friday, [later, moved], links, { ...state, read: ['move'] })[0].lines[0]).toMatch(/Sat.* → Fri/)
  expect(planReview([], [{ ...moved, removed: true }], [], state)[0]).toMatchObject({ removed: true, actor: 'Assistant' })
  expect(planReview(plans, [{ ...moved, removed: true }], links, state)).toEqual([])
})
