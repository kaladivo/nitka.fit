import type { Exercise } from './types'
import catalog from './catalog.json'

export type ExerciseRef = Pick<Exercise, 'name' | 'exerciseId'>

export type Movement = {
  id: string
  name: string
  aliases?: string[]
  primary: string[]
  secondary: string[]
  equipment: string[]
  video?: string
  cues?: string[]
  // Logged by time instead of reps.
  timed?: boolean
}

export const library: Movement[] = catalog

const normalize = (text: string) => text.toLowerCase().replace(/['’]/g, '').replace(/[-‐‑–\s]+/g, ' ').trim()
const ids = new Map(library.map(item => [item.id, item]))
const names = new Map<string, Movement>()
const index = library.map(item => {
  const labels = [item.name, ...item.aliases ?? []].map(normalize)
  for (const label of labels) names.set(label, item)
  const tags = normalize([...item.primary, ...item.secondary, ...item.equipment].join(' ')).split(' ')
  return { item, words: labels.join(' ').split(' '), tags }
})

export const byId = (id: string) => ids.get(id)
export const lookup = (name: string) => names.get(normalize(name))
export function resolveExercise(name: string, exerciseId?: string) {
  return (exerciseId ? byId(exerciseId) : undefined) ?? lookup(name)
}

export function exerciseKey({ name, exerciseId }: ExerciseRef) {
  return resolveExercise(name, exerciseId)?.id ?? 'custom:' + name.trim().toLowerCase()
}

export function search(query: string, videosOnly = false) {
  const normalized = normalize(query)
  if (!normalized && query.trim()) return []
  const tokens = normalized.split(' ')
  const exact = byId(query.trim().toLowerCase()) ?? names.get(normalized)
  const matches: Movement[] = []
  const related: Movement[] = []
  for (const { item, words, tags } of index) {
    if (videosOnly && !item.video) continue
    const inName = (token: string) => words.some(word => word.startsWith(token))
    if (item === exact) matches.unshift(item)
    else if (tokens.every(inName)) matches.push(item)
    else if (tokens.every(token => inName(token) || tags.some(word => word.startsWith(token)))) related.push(item)
  }
  return matches.concat(related)
}
