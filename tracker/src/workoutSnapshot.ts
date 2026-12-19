import type { FitnessRecord } from '../../shared/types'
import type { LiveSession } from './live/model'
import { entries, ongoingSessions } from './record'

export function workoutSnapshot(record: FitnessRecord) {
  const active = ongoingSessions(entries(record))[0]
  if (!active) return null
  const { id, startedAt, durationSeconds, nitkaLive }: LiveSession = active.session
  const { since, remainderMs, restEnd } = nitkaLive ?? {}
  return { version: 1, id, startedAt, durationSeconds, since, remainderMs, restEnd }
}
