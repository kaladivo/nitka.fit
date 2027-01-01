import { chime } from '../platform'

type Timer = { end: number; stop: () => void }
type Cooking = { servings?: number; step: number; timers: Map<number, Timer>; startedAt: number }

// Cooking progress belongs to this device and this run of the app, never to the record.
// Timers live here so one still rings after leaving the cooking screen.
const sessions = new Map<string, Cooking>()
const forgottenAfter = 6 * 3600_000

export function isCooking(key: string) {
  const session = sessions.get(key)
  if (!session) return false
  const ticking = [...session.timers.values()].some(timer => timer.end > Date.now())
  return ticking || Date.now() - session.startedAt < forgottenAfter && (session.step > 0 || session.timers.size > 0)
}

export const servingsCooking = (key: string) => isCooking(key) ? sessions.get(key)?.servings : undefined

export function cooking(key: string, servings?: number) {
  const current = isCooking(key) && sessions.get(key)
  if (current) return Object.assign(current, { servings })
  finishCooking(key)
  const session: Cooking = { servings, step: 0, timers: new Map(), startedAt: Date.now() }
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
