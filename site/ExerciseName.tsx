import { resolveExercise, type ExerciseRef } from '../shared/exercises'

export function ExerciseName({ name, exerciseId }: ExerciseRef) {
  const item = resolveExercise(name, exerciseId)
  return item ? <a href={'/exercises/' + item.id + '/'} target="_blank" rel="noopener noreferrer">{name}</a> : <>{name}</>
}
