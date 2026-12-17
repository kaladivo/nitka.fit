import type { Session } from './types'

export type TimerState = { since?: number | null; remainderMs?: number }

export function elapsedMs(session: Session & { nitkaLive?: TimerState }, now: number) {
  const since = session.nitkaLive?.since
  const baseline = since === undefined ? Date.parse(session.startedAt ?? '') : since
  const delta = baseline != null && Number.isFinite(baseline) ? Math.max(0, now - baseline) : 0
  if (since === undefined) return Math.max(delta, (session.durationSeconds ?? 0) * 1000)
  return (session.durationSeconds ?? 0) * 1000 + (session.nitkaLive?.remainderMs ?? 0) + delta
}
