import { elapsedMs } from '../../../shared/elapsed'
import type { Activity } from '../../../shared/types'
import { isMeditation } from './bell'
import { isStrength, nextStep, running, seconds, steps, update, type LiveSession } from './model'

export type Cue = 'set' | 'finish' | 'bell' | 'rest'
export type Preference = 'haptics' | 'rest' | 'bell' | 'alerts' | 'sensitive'
export type FeedbackSettings = Record<Preference | 'denied' | 'sound' | 'lockScreen' | 'timeSensitive', boolean>

export interface Feedback {
  feedbackSettings(): Promise<FeedbackSettings>
  setFeedback(name: Preference, enabled: boolean): Promise<FeedbackSettings>
  playCue(cue: Cue, preview: boolean): Promise<void>
}

export function completionCue(activity: Activity, session: LiveSession, now: number): Cue | undefined {
  if (!isMeditation(activity) || isStrength(activity, session)) return 'finish'
  const target = Math.round((activity.targetMinutes ?? 0) * 60)
  if (!target || seconds(session, now) < target) return 'bell'
}

export function restAgain(activity: Activity, session: LiveSession, deadline: number, now: number) {
  const end = session.nitkaLive?.restEnd
  if (!end || session.status !== 'in_progress' || !running(session) || deadline > now) return
  if (now - elapsedMs(session, now) + end * 1000 !== deadline || !nextStep(steps(activity, session), session)) return
  const restStart = seconds(session, now)
  return update(session, {}, { restStart, restEnd: restStart + 15 }, now)
}
