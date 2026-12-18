import type { Session } from '../../../shared/types'
import catalog from './catalog.json'

export type Movement = {
  name: string
  primary: string[]
  secondary: string[]
  equipment: string[]
  video?: string
  cues?: string[]
}

const aliases: Record<string, string[]> = {
  'Barbell Bench Press': ['Bench press', 'Barbell Bench Press - Medium Grip', 'Flat barbell bench press', 'BB bench'],
  'Dumbbell Bench Press': ['Dumbbell press', 'DB bench press', 'DB bench', 'DB press'],
  'Incline Bench Press': ['Incline barbell bench press', 'Barbell Incline Bench Press - Medium Grip'],
  'Incline Dumbbell Press': ['Incline dumbbell bench press', 'Incline DB press'],
  'Close-Grip Bench Press': ['Close-Grip Barbell Bench Press'],
  'Overhead Press': ['OHP', 'Barbell overhead press', 'Military press', 'Standing military press'],
  'Barbell Back Squat': ['Squat', 'Back squat', 'Barbell squat'],
  'Barbell Front Squat': ['Front squat', 'Front barbell squat'],
  'Dumbbell Goblet Squat': ['Goblet squat'],
  'Barbell Deadlift': ['Deadlift', 'Conventional deadlift'],
  'Romanian Deadlift': ['RDL', 'Barbell Romanian deadlift'],
  'Stiff-Leg Deadlift': ['Stiff-legged barbell deadlift'],
  'Push-Up': ['Pushup', 'Pushups', 'Push-ups'],
  'Pullups': ['Pull-up', 'Pull-ups', 'Pullup'],
  'Chin-Up': ['Chinups', 'Chin-ups', 'Chinup'],
  'Barbell Bent-Over Row': ['Barbell row', 'Bent over barbell row'],
  'Lat Pulldown': ['Lat pull down'],
  'Seated Cable Row': ['Seated cable rows'],
  'V-Bar Lat Pulldown': ['V-bar pulldown'],
  'Cable Face Pull': ['Face pull', 'Face pulls'],
  'Dumbbell Lateral Raise': ['Side lateral raise', 'Lateral raise', 'DB lateral raise'],
  'Dumbbell Front Raise': ['Front dumbbell raise'],
  'Seated Arnold Press': ['Arnold dumbbell press', 'Arnold press'],
  'Barbell Upright Row': ['Upright barbell row'],
  'Standing Barbell Curl': ['Barbell curl'],
  'Standing Hammer Curl': ['Hammer curl', 'Hammer curls'],
  'Bench Dip': ['Bench dips'],
  'Chest Dip': ['Dips - Chest Version'],
  'Kneeling Cable Crunch': ['Cable crunch'],
  'Barbell Hip Thrust': ['Hip thrust'],
  'Back Extension': ['Hyperextensions (Back Extensions)'],
  'Leg Extension': ['Leg extensions'],
  'Lying Leg Curl': ['Lying leg curls'],
  'Standing Calf Raise': ['Standing calf raises'],
}

const normalize = (text: string) => text.trim().toLowerCase().replace(/[-‐‑–\s]+/g, ' ')
const byName = new Map<string, Movement>()
const library: Movement[] = []
for (const item of catalog) {
  // Video entries come first and take precedence over equivalent metadata-only lifts.
  if (byName.has(normalize(item.name))) continue
  library.push(item)
  for (const name of [item.name, ...aliases[item.name] ?? []]) byName.set(normalize(name), item)
}

export const lookup = (name: string) => byName.get(normalize(name))
const identity = (name: string) => lookup(name)?.name ?? name.trim().toLowerCase()

const index = library.map(item => {
  const names = normalize([item.name, ...aliases[item.name] ?? []].join(' ')).split(' ')
  const tags = normalize([...item.primary, ...item.secondary, ...item.equipment].join(' ')).split(' ')
  return { item, names, tags }
})

export function search(query: string, videosOnly = false) {
  const tokens = normalize(query).split(' ')
  const exact = lookup(query)
  const names: Movement[] = []
  const tags: Movement[] = []
  for (const entry of index) {
    const { item } = entry
    if (videosOnly && !item.video) continue
    const inName = (token: string) => entry.names.some(word => word.startsWith(token))
    if (item === exact) names.unshift(item)
    else if (tokens.every(inName)) names.push(item)
    else if (tokens.every(token => inName(token) || entry.tags.some(word => word.startsWith(token)))) tags.push(item)
  }
  return names.concat(tags)
}

export function alternatives(name: string) {
  const current = lookup(name)
  if (!current) return []
  const overlap = (item: Movement) => item.secondary.filter(group => current.secondary.includes(group)).length
  return library.filter(item => item !== current && item.primary.includes(current.primary[0]))
    .sort((a, b) => Number(!!b.video) - Number(!!a.video) || overlap(b) - overlap(a)).slice(0, 3)
}

export function exerciseSets(session: Session, name: string) {
  const target = identity(name)
  return (session.exercises ?? []).flatMap(ex => identity(ex.name) === target ? ex.sets : [])
}

export function exerciseHistory(sessions: Session[], name: string) {
  return sessions.flatMap(session => {
    if (session.status !== 'completed') return []
    const sets = exerciseSets(session, name)
    return sets.length ? [{ id: session.id, startedAt: session.startedAt!, sets }] : []
  }).sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))
}
