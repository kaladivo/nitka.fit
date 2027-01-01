import { chime } from '../platform'

type Timer = { end: number; stop: () => void }
type Cooking = { step: number; timers: Map<number, Timer> }

// Cooking progress belongs to this device and this run of the app, never to the record.
// Timers live here so one still rings after leaving the cooking screen.
const sessions = new Map<string, Cooking>()

export function cooking(key: string) {
  const session = sessions.get(key) ?? { step: 0, timers: new Map<number, Timer>() }
  sessions.set(key, session)
  return session
}

export function startTimer({ timers }: Cooking, step: number, seconds: number) {
  stopTimer(timers, step)
  const sound = chime()
  const ring = setTimeout(sound.ring, seconds * 1000)
  timers.set(step, { end: Date.now() + seconds * 1000, stop: () => { clearTimeout(ring); sound.stop() } })
}

export function stopTimer(timers: Cooking['timers'], step: number) {
  timers.get(step)?.stop()
  timers.delete(step)
}

export function finishCooking(key: string) {
  sessions.get(key)?.timers.forEach(timer => timer.stop())
  sessions.delete(key)
}
