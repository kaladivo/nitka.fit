import { pluginUrl, saveZip } from './saveZip'
import { strToU8, zipSync } from 'fflate'
import type { FitnessRecord } from '../../shared/types'
import { version } from '../../skill/plugin.json'
import { linkedPlugin } from './connections/plugin'
import { ymd } from './record'

export function archive(record: FitnessRecord) {
  const files: Record<string, Uint8Array> = {}
  function put(path: string, contents: string) {
    if (files[path]) throw new Error('Duplicate export path')
    files[path] = strToU8(contents)
  }
  function json(item: object) {
    return JSON.stringify({ ...item, $schema: undefined }, null, 2)
  }
  function fileId(value: string) {
    if (/[\\/\x00-\x1f]/.test(value)) throw new Error('Invalid record ID')
    return value
  }
  put('PROFILE.md', record.profile)
  put('GOALS.md', record.goals)
  for (const note of record.notes) put('notes/' + note.date + '-' + fileId(note.id) + '.md', note.content)
  const dates = new Map<string, string>()
  for (const plan of record.plans) {
    put('plans/' + plan.weekStart + '.json', json(plan))
    for (const a of plan.activities) dates.set(a.id, a.date)
  }
  for (const session of record.sessions) {
    const date = session.status === 'skipped' ? dates.get(session.plannedActivityId ?? '') : session.startedAt?.slice(0, 10)
    if (!date) throw new Error('Missing date for a skipped activity')
    put('sessions/' + date + '-' + fileId(session.id) + '.json', json(session))
  }
  for (const measurement of record.measurements) {
    put('measurements/' + measurement.measuredAt.slice(0, 10) + '-' + fileId(measurement.id) + '.json', json(measurement))
  }
  for (const kind of ['recipes', 'shopping'] as const) {
    for (const item of record[kind]) put(kind + '/' + fileId(item.id) + '.json', json(item))
  }
  for (const meal of record.meals) put('meals/' + meal.date + '-' + fileId(meal.id) + '.json', json(meal))
  for (const entry of record.food) put('food/' + entry.eatenAt.slice(0, 10) + '-' + fileId(entry.id) + '.json', json(entry))
  return zipSync(files)
}

export function download(record: FitnessRecord) {
  return saveZip('nitka-' + ymd() + '.zip', archive(record))
}

export async function downloadPlugin(id?: string) {
  const response = await fetch(pluginUrl)
  if (!response.ok || response.headers.get('content-type')?.includes('text/html')) throw new Error('Plugin unavailable')
  const zip = new Uint8Array(await response.arrayBuffer())
  if (id === undefined) return saveZip(`nitka-plugin-${version}.zip`, zip)
  return saveZip('nitka-linked-plugin.zip', linkedPlugin(zip, id))
}
