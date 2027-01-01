import { elapsedMs } from '../../../shared/elapsed'
import type { Activity, FitnessRecord, LoggedSet } from '../../../shared/types'
import { entries, nameOf, ongoingSessions } from '../record'
import { isMeditation } from './bell'
import {
  editSet, isStrength, logSet, nextStep, previousSets, running, seconds, selectStep, setsFor,
  steps, suggestedSet, toggleTimer, update, type LiveSession,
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
  const step = nextStep(list, session)
  const set = step && step.done < step.sets
    ? suggestedSet(step, history[step.slot] ?? [], setsFor(session, step)) : undefined
  return { list, step, set: set && label(set).length <= 18 ? set : undefined }
}

function label({ kg, kgPerHand, reps }: LoggedSet) {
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
  const { list, step, set } = target(workout)
  const paused = !running(session)
  const elapsed = elapsedMs(session, now) + (workout.meditated ?? 0) * 1000
  const strength = isStrength(activity, session)
  const quiet = !strength && isMeditation(activity)
  const pair = step?.superset && list.filter(item => item.superset === step.superset)
  const position = step?.superset && pair && pair.length > 1
    ? (step.superset.length === 1 ? step.superset : 'Superset ') + (pair.indexOf(step) + 1) + ' · ' : ''
  const done = strength && list.length > 0 && !step
  const rest = step && session.nitkaLive?.restEnd
  const duration = quiet ? Math.round((activity.targetMinutes ?? 0) * 60) : 0
  return {
    kind: strength ? 'strength' : quiet ? 'meditation' : 'timer',
    title: (done ? 'All sets logged' : step?.name ?? nameOf(activity)).slice(0, 60),
    progress: step && set ? (step.done + 1) + '/' + step.sets : undefined,
    detail: step ? position + (step.done < step.sets ? 'Set ' + (step.done + 1) + '/' + step.sets : 'Extra set')
      : session.distanceKm != null ? session.distanceKm.toFixed(2) + ' km last saved' : undefined,
    set: set ? label(set) : undefined,
    undo: !!lastQuickSet(session), done, paused,
    clock: paused ? elapsed : now - elapsed,
    rest: rest && rest * 1000 > elapsed ? rest : undefined, duration: duration > 0 ? duration : undefined,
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
    const undone = editSet(activity, session, { exercise, index: session.exercises[exercise].sets.length - 1 }, undefined, now)
    const step = steps(activity, undone).find(item => item.slot === quick.slot)
    return step && selectStep(undone, step)
  }
  if (action !== 'log' || resting) return
  const { list, step, set } = target(workout)
  if (!step || !set) return
  const logged = logSet(session, list, step, { ...set, id }, now)
  if (logged === session) return
  return { ...logged, nitkaLive: { ...logged.nitkaLive, quickSet: { id, slot: step.slot } } }
}
