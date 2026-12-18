import { expect, test } from 'bun:test'
import type { Session } from '../../../shared/types'
import { previousSets, setsFor } from '../live/model'
import { exerciseHistory, lookup, search } from './library'

test('search suggests variants but only exact names and aliases resolve to a demo', () => {
  const bench = lookup(' bench PRESS ')
  expect(bench?.video).toBe('barbell-bench-press')
  expect(bench).toBe(search('bench press')[0])
  expect(search('dumbbell chest', true).map(item => item.name)).toContain('Dumbbell Bench Press')
  expect(lookup('Paused bench press')).toBeUndefined()
  expect(lookup('RDL')?.name).toBe('Romanian Deadlift')
})

test('history groups aliases by session and keeps warm-ups out of the next working set', () => {
  const warmup = { reps: 12, kg: 20, isWarmup: true }
  const work = { reps: 8, kg: 70 }
  const session: Session = {
    version: 1, id: 'a', activity: 'strength', status: 'completed', startedAt: '2026-03-01T10:00:00Z',
    exercises: [
      { name: 'Bench press', sets: [warmup] },
      { name: 'Dumbbell bench press', sets: [{ reps: 10, kgPerHand: 20 }] },
      { name: 'Barbell Bench Press', sets: [work] },
    ],
  }
  const sessions: Session[] = [session,
    { ...session, id: 'b', startedAt: '2026-03-03T10:00:00Z', exercises: session.exercises?.slice(0, 1) },
    { ...session, id: 'c', status: 'in_progress' },
  ]
  expect(exerciseHistory(sessions, 'Bench press').map(entry => entry.sets)).toEqual([[warmup], [warmup, work]])
  expect(previousSets(sessions, 'Bench press')).toEqual([work])
  expect(setsFor({ ...session, status: 'in_progress' }, 'Bench press')).toEqual([work])
})
