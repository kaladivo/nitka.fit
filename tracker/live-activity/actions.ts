import { applyControl, workoutCard, type Workout } from '../src/live/activity'

// LiveActivityIntent can wake the app without starting a React Native scene.
function perform(input: string, action: string, id: string, now: number) {
  const workout: Workout = JSON.parse(input)
  const changed = applyControl(workout, action, id, now)
  if (changed) workout.session = changed
  return JSON.stringify({ current: changed ? JSON.stringify(workout) : input, card: workoutCard(workout, now) })
}

Object.assign(globalThis, { perform })
