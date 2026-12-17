import { unzipSync } from 'fflate'
import { parseFiles } from '../shared/validate'
import type { FitnessRecord } from '../shared/types'

export type Source = { path: string; content: string }

export function inspect(files: Source[], problems: string[] = []) {
  const { record, errors, documents } = parseFiles(files)
  const counts = {
    plans: record.plans.length,
    sessions: record.sessions.length,
    notes: record.notes.length,
    measurements: record.measurements.length,
    profile: Number(documents.has('PROFILE.md')),
    goals: Number(documents.has('GOALS.md')),
  }
  const total = Object.values(counts).reduce((a, b) => a + b, 0)
  return { record, counts, total, errors: [...problems, ...errors] }
}

export async function importFiles(selected: File[]) {
  const files: Source[] = []
  const problems: string[] = []
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const limit = 16 * 1024 * 1024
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
  ].filter(Boolean).sort()
  return dates.at(-1) ?? record.plans.map(plan => plan.weekStart).sort().at(-1) ?? new Date().toLocaleDateString('sv-SE')
}
