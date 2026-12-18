import { expect, test } from 'bun:test'
import { render } from 'preact-render-to-string'
import { exerciseKey } from '../shared/exercises'
import { ExerciseName } from './ExerciseName'

test('record links use only catalog IDs and keep display names local', () => {
  const label = { name: 'Private <label>', exerciseId: 'barbell-bench-press' }
  const html = render(<ExerciseName {...label} />)
  expect(html).toContain('href="/exercises/barbell-bench-press/" target="_blank" rel="noopener noreferrer"')
  expect(html).toContain('Private &lt;label')
  expect(render(<ExerciseName name={label.name} exerciseId="../personal" />)).not.toContain('href=')
  expect(exerciseKey(label)).toBe(exerciseKey({ name: 'Bench press' }))
  expect(exerciseKey(label)).not.toBe(exerciseKey({ ...label, exerciseId: 'dumbbell-bench-press' }))
})
