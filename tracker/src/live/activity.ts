import { elapsedMs } from '../../../shared/elapsed'
import { isWorking } from '../../../shared/workout'
import type { Activity, FitnessRecord, LoggedSet } from '../../../shared/types'
import { entries, nameOf, ongoingSessions, timestamp } from '../record'
import { isMeditation } from './bell'
import {
  clock, heldStep, isStrength, logSet, nextStep, previousSets, reopenSet, running, seconds, setsFor,
  startHold, steps, stopHold, toggleTimer, upcomingSets, update, type LiveSession,
} from './model'

export type Workout = { meditated?: number; activity: Activity; session: LiveSession; history: Record<string, LoggedSet[]> }

export function activeWorkout(record: FitnessRecord): Workout | undefined {
  const active = ongoingSessions(entries(record))[0]
  if (!active) return
  const { activity, session } = active
  const history = Object.fromEntries(steps(activity, session).map(step => [step.slot, previousSets(record.sessions, step)]))
  return { activity, session, history, meditated: active.meditation?.seconds }
}

function target({ activity, session, history }: Workout) {
  const list = steps(activity, session)
  // A running hold stays in charge, even while you look at another exercise or after its last planned set.
  const held = heldStep(list, session)
  const step = held ?? nextStep(list, session)
  const upcoming = step ? upcomingSets(step, history[step.slot] ?? [], setsFor(session, step)) : []
  const set = held ? session.nitkaLive!.hold!.set : upcoming.at(0)
  return { list, step, held, set, fits: !!set && label(set).length <= 18 }
}

function label({ kg, kgPerHand, reps, durationSeconds }: LoggedSet) {
  const load = kgPerHand != null ? kgPerHand + ' kg/hand' : kg != null ? kg + ' kg' : ''
  if (durationSeconds) return [load, clock(durationSeconds)].filter(Boolean).join(' × ')
  if (kgPerHand != null) return kgPerHand + ' kg/hand × ' + reps
  return kg != null ? kg + ' kg × ' + reps : reps + (reps === 1 ? ' rep' : ' reps')
}

function lastQuickSet(session: LiveSession) {
  const last = session.exercises?.at(-1)
  const quick = session.nitkaLive?.quickSet
  if (quick && last?.sets.at(-1)?.id === quick.id) return quick
}

export function workoutCard(workout: Workout, now: number) {
  const { activity, session } = workout
  const { list, step, held, set, fits } = target(workout)
  const paused = !running(session)
  const elapsed = elapsedMs(session, now) + (workout.meditated ?? 0) * 1000
  const strength = isStrength(activity, session)
  const quiet = !strength && isMeditation(activity)
  const pair = step?.superset && list.filter(item => item.superset === step.superset)
  const position = step?.superset && pair && pair.length > 1
    ? (step.superset.length === 1 ? step.superset : 'Superset ') + (pair.indexOf(step) + 1) + ' · ' : ''
  const done = strength && list.length > 0 && !step
  const rest = step && session.nitkaLive?.restEnd
  const hold = held && session.nitkaLive?.hold?.start
  const setName = !step ? '' : !set || isWorking(set) ? step.pending.length ? 'Set ' + (step.done + 1) + '/' + step.sets : 'Extra set'
    : set.isWarmup ? 'Warm-up' : 'Drop set'
  const duration = quiet ? Math.round((activity.targetMinutes ?? 0) * 60) : 0
  return {
    kind: strength ? 'strength' : quiet ? 'meditation' : 'timer',
    title: (done ? 'All sets logged' : step?.name ?? nameOf(activity)).slice(0, 60),
    progress: step && set ? set.isWarmup ? 'W' : set.isDrop ? 'Drop' : (step.done + 1) + '/' + step.sets : undefined,
    detail: step ? position + setName
      : session.distanceKm != null ? session.distanceKm.toFixed(2) + ' km last saved' : undefined,
    set: set && (fits || held) ? label(set) : undefined,
    undo: !!lastQuickSet(session), done, paused,
    clock: paused ? elapsed : now - elapsed,
    rest: rest && rest * 1000 > elapsed ? rest : undefined, duration: duration > 0 ? duration : undefined,
    hold, holdTarget: hold != null ? set?.durationSeconds : undefined, timed: !!set?.durationSeconds,
  }
}

export function applyControl(workout: Workout, action: string, id: string, now: number): LiveSession | undefined {
  const { activity, session } = workout
  if (session.status !== 'in_progress') return
  if (action === (running(session) ? 'pause' : 'resume')) return toggleTimer(session, now)
  if (!running(session)) return
  const end = session.nitkaLive?.restEnd ?? 0
  const resting = end > seconds(session, now)
  if (action === 'extend' || action === 'skip') {
    if (resting) return update(session, {}, { restEnd: action === 'extend' ? end + 15 : 0 }, now)
    return
  }
  if (action === 'undo') {
    const quick = lastQuickSet(session)
    if (!quick || !session.exercises?.length) return
    const exercise = session.exercises.length - 1
    const index = session.exercises[exercise].sets.length - 1
    return reopenSet(activity, session, { exercise, index, set: session.exercises[exercise].sets[index] }, now)
  }
  if (action !== 'log' && action !== 'start' && action !== 'stop') return
  const { list, step, held, set, fits } = target(workout)
  if (!step || !set || resting || !held && !fits) return
  const holding = !!held
  if (action === 'start') return holding || !set.durationSeconds ? undefined : startHold(session, step, set, now)
  if (holding !== (action === 'stop')) return
  const logged = (holding ? stopHold : logSet)(session, list, step, { ...set, id, completedAt: timestamp(new Date(now)) }, now)
  if (logged === session) return
  return { ...logged, nitkaLive: { ...logged.nitkaLive, quickSet: { id, slot: step.slot } } }
}
