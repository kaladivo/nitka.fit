import { elapsedMs } from '../../../shared/elapsed'
import type { Activity, Session } from '../../../shared/types'
import type { Entry } from '../record'
import { isStrength, running, type LiveSession } from './model'

export const isMeditation = (activity: Activity) => /^meditat(ion|e)$/i.test(activity.activity)

// Slightly detuned pairs give the bell a slow shimmer as the higher tones fade.
export const partials = [
  [392, 0.21, 4.8], [392.65, 0.12, 4.4], [1046, 0.075, 2.8],
  [1048, 0.045, 2.5], [1962, 0.03, 1.4], [3128, 0.012, 0.6],
]

export function prepareBell() {
  try {
    // Unlock playback during the user's Start or Resume gesture.
    const audio = new AudioContext()
    const close = () => { void audio.close().catch(() => {}) }
    const resume = () => { if (audio.state !== 'running') void audio.resume().catch(() => {}) }
    resume()
    return {
      close,
      ring() {
        resume()
        const start = audio.currentTime
        for (const [frequency, level, length] of partials) {
          const tone = audio.createOscillator()
          const envelope = audio.createGain()
          tone.frequency.value = frequency
          envelope.gain.setValueAtTime(0, start)
          envelope.gain.linearRampToValueAtTime(level, start + 0.018)
          envelope.gain.exponentialRampToValueAtTime(0.00001, start + length)
          tone.connect(envelope).connect(audio.destination)
          tone.start(start)
          tone.stop(start + length)
        }
        setTimeout(close, 5000)
      },
    }
  } catch {
    // Audio may be disabled or unavailable in this browser.
    return undefined
  }
}

export function meditationBells(prepare = prepareBell) {
  type Alarm = { sound?: ReturnType<typeof prepare>; timer?: ReturnType<typeof setTimeout>; rung: boolean }
  const alarms = new Map<string, Alarm>()

  function stop(alarm: Alarm) {
    clearTimeout(alarm.timer)
    alarm.sound?.close()
    alarm.sound = undefined
  }

  function ring(alarm: Alarm) {
    if (alarm.rung) return
    alarm.rung = true
    clearTimeout(alarm.timer)
    const sound = alarm.sound ?? prepare()
    alarm.sound = undefined
    try { sound?.ring() } catch { sound?.close() }
  }

  function schedule(alarm: Alarm, activity: Activity, session: LiveSession, meditated: number) {
    clearTimeout(alarm.timer)
    const target = Math.round((activity.targetMinutes ?? 0) * 60) * 1000
    if (alarm.rung || !target) return stop(alarm)
    const remaining = target - meditated * 1000 - elapsedMs(session, Date.now())
    if (remaining <= 0) {
      // Opening an already elapsed meditation shouldn't play a late bell.
      if (alarm.sound && running(session)) ring(alarm)
      else {
        stop(alarm)
        alarm.rung = true
      }
      return
    }
    if (!running(session)) return stop(alarm)
    alarm.sound ??= prepare()
    if (alarm.sound) alarm.timer = setTimeout(() => schedule(alarm, activity, session, meditated), Math.min(remaining, 2147483647))
  }

  return {
    open(activity: Activity, session: Session, meditated = 0) {
      if (!isMeditation(activity) || session.status !== 'in_progress' || isStrength(activity, session)) return
      const alarm = alarms.get(session.id) ?? { rung: false }
      alarms.set(session.id, alarm)
      schedule(alarm, activity, session, meditated)
    },
    complete(id: string) {
      const alarm = alarms.get(id)
      if (alarm) ring(alarm)
    },
    sync(entries: Entry[]) {
      for (const [id, alarm] of alarms) {
        const entry = entries.find(item => item.session?.id === id)
        if (entry?.session?.status === 'in_progress' && isMeditation(entry.activity)) {
          schedule(alarm, entry.activity, entry.session, entry.meditation?.seconds ?? 0)
        } else {
          stop(alarm)
          alarms.delete(id)
        }
      }
    },
  }
}
