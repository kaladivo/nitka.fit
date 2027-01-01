import { unzipSync } from 'fflate'
import { parseFiles, parseRecord } from '../shared/validate'
import { byMealTime } from '../shared/food'
import { noteParts } from '../shared/note'
import { measurementOrder } from '../shared/format'
import type { FitnessRecord, Session } from '../shared/types'

export type Source = { path: string; content: string }
const limit = 16 * 1024 * 1024

function summarize(record: FitnessRecord, profile: boolean, goals: boolean, errors: string[]) {
  const planned = new Map(record.plans.flatMap(p => p.activities.map(a => [a.id, a.date] as const)))
  const time = (s: Session) => {
    const day = s.status === 'skipped' ? planned.get(s.plannedActivityId ?? '') : s.startedAt
    return day ? Date.parse(day) : -Infinity
  }
  record.sessions.sort((a, b) => time(b) - time(a) || a.id.localeCompare(b.id))
  record.notes.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id))
  record.plans.sort((a, b) => b.weekStart.localeCompare(a.weekStart))
  record.measurements.sort((a, b) => measurementOrder(b, a))
  record.recipes.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
  record.meals.sort((a, b) => b.date.localeCompare(a.date) || byMealTime(a, b))
  record.food.sort((a, b) => Date.parse(b.eatenAt) - Date.parse(a.eatenAt) || a.id.localeCompare(b.id))
  record.shopping.sort((a, b) => b.weekStart.localeCompare(a.weekStart) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
  const counts = {
    plans: record.plans.length,
    sessions: record.sessions.length,
    notes: record.notes.length,
    measurements: record.measurements.length,
    recipes: record.recipes.length,
    meals: record.meals.length,
    food: record.food.length,
    shopping: record.shopping.length,
    profile: Number(profile),
    goals: Number(goals),
  }
  const total = Object.values(counts).reduce((a, b) => a + b, 0)
  return { record, counts, total, errors }
}

export function inspect(files: Source[], problems: string[] = []) {
  const { record, errors, documents } = parseFiles(files)
  return summarize(record, documents.has('PROFILE.md'), documents.has('GOALS.md'), [...problems, ...errors])
}

export function inspectEvolu(snapshot: FitnessRecord) {
  const { record, errors } = parseRecord(snapshot)
  const data = summarize(record, !!record.profile, !!record.goals, errors)
  if (!data.total && errors.length) throw new Error('Invalid fitness record')
  return data
}

function inferPath(text: string) {
  if (/^# Profile[ \t]*(?:\r?\n|$)/i.test(text)) return 'PROFILE.md'
  if (/^# Goals[ \t]*(?:\r?\n|$)/i.test(text)) return 'GOALS.md'
  const { doc } = noteParts(text)
  if (doc) {
    const date = doc.get('date')
    const id = doc.get('id')
    if (typeof date === 'string' && typeof id === 'string') return date + '-' + id + '.md'
  }
  if (text.startsWith('{')) {
    let data: Record<string, unknown>
    try { data = JSON.parse(text) } catch { throw new Error('Check the JSON syntax.') }
    if (typeof data.id === 'string' && ('ingredients' in data || 'weekStart' in data && !('activities' in data))) return data.id + '.json'
    if (typeof data.weekStart === 'string') return data.weekStart + '.json'
    const date = data.measuredAt ?? data.startedAt ?? data.eatenAt ?? data.date
    if (typeof date === 'string' && typeof data.id === 'string') return date.slice(0, 10) + '-' + data.id + '.json'
  }
  throw new Error('Enter the original filename so the viewer can identify this file.')
}

export function inspectText(content: string, filename: string) {
  if (!content.trim()) throw new Error('Paste a Markdown or JSON file.')
  if (new Blob([content]).size > limit) throw new Error('Paste up to 16 MB at a time.')
  const path = filename.trim() || inferPath(content.trim())
  const data = inspect([{ path, content: filename.trim() ? content : content.trimStart() }])
  if (!data.total) throw new Error(data.errors[0] ?? 'Use a source file instead of generated context.')
  return data
}

export async function importFiles(selected: File[]) {
  const files: Source[] = []
  const problems: string[] = []
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let remaining = limit
  let slots = 4000

  function accept(size: number) {
    if (size > remaining || !slots) throw new Error('Open up to 16 MB or 4,000 files at a time.')
    remaining -= size
    slots--
  }
  function add(path: string, bytes: Uint8Array) {
    try {
      files.push({path, content: decoder.decode(bytes)})
    } catch {
      problems.push(path + ' is not UTF-8 text.')
    }
  }
  for (const file of selected) {
    const bytesBefore = remaining
    const slotsBefore = slots
    try {
      if (/\.zip$/i.test(file.name)) {
        if (file.size > limit) throw new Error('Choose a ZIP under 16 MB.')
        const names = new Set<string>()
        const archive = unzipSync(new Uint8Array(await file.arrayBuffer()), {
          filter({name, originalSize}) {
            if (name.endsWith('/') || name.startsWith('__MACOSX/') || name.endsWith('.DS_Store')) return false
            if (names.has(name)) throw new Error('Duplicate ZIP entry ' + name)
            names.add(name)
            accept(originalSize)
            return true
          }
        })
        for (const [path, bytes] of Object.entries(archive)) add(path, bytes)
      } else {
        accept(file.size)
        add(file.name, new Uint8Array(await file.arrayBuffer()))
      }
    } catch (error) {
      remaining = bytesBefore
      slots = slotsBefore
      problems.push(file.name + ' · ' + (error instanceof Error ? error.message : 'Could not open file'))
    }
  }
  return inspect(files, problems)
}

export function asOf(record: FitnessRecord) {
  const dates = [
    ...record.notes.map(n => n.date),
    ...record.sessions.map(s => s.startedAt?.slice(0, 10)),
    ...record.measurements.map(m => m.measuredAt.slice(0, 10)),
    ...record.food.map(f => f.eatenAt.slice(0, 10)),
  ].filter(Boolean).sort()
  const planned = [...record.plans, ...record.shopping].map(item => item.weekStart).concat(record.meals.map(m => m.date))
  return dates.at(-1) ?? planned.sort().at(-1) ?? new Date().toLocaleDateString('sv-SE')
}
