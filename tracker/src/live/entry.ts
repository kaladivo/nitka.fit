import type { QueuedSet } from '../../../shared/workout'
import type { LoggedSet } from '../../../shared/types'
import { clock, numeric, type Step } from './model'
import type { Member } from './SetTable'

export type Field = 'load' | 'reps' | 'time'
// What is typed in a field. `hand` means the load is per hand, which an empty field can't tell.
export type Entry = { field: Field; text: string; hand: boolean; fresh: boolean }
// An upcoming set as it was when its field or menu opened. An assistant can swap the exercise or use up the row meanwhile.
export type Place = { slot: string; index: number; name: string; rows: number }
export const placeOf = ({ slot, name, pending }: Step, index: number): Place => ({ slot, index, name, rows: pending.length })
export const isCurrent = (place: Place, list: Step[]) =>
  list.some(step => step.slot === place.slot && step.name === place.name && step.pending.length === place.rows)
export type CellEntry = Entry & Place

export const fieldsOf = (set: LoggedSet): Field[] => ['load', set.durationSeconds ? 'time' : 'reps']

export function fieldText(set: LoggedSet, field: Field) {
  if (field === 'load') return String(set.kgPerHand ?? set.kg ?? '')
  if (field === 'time') return set.durationSeconds ? clock(set.durationSeconds) : ''
  return String(set[field] ?? '')
}

// Digits fill minutes and seconds from the right, so 130 means 1:30 and 90 means 90 seconds.
export function readTime(text: string) {
  const typed = text.replace(/[^\d:]/g, '')
  const parts = typed.includes(':') ? typed.split(':') : [typed.slice(-5, -2), typed.slice(-2)]
  return parts.reduce((total, part) => total * 60 + Number(part), 0)
}

export function readField(field: Field, text: string) {
  return field === 'time' ? readTime(text) : numeric(text, field !== 'load')
}

export function validField(field: Field, text: string) {
  if (!text) return field === 'load'
  const value = readField(field, text)
  return field === 'time' ? value > 0 : !Number.isNaN(value)
}

// Undefined means the text can't be used yet.
export function fieldPatch({ field, text, hand }: Entry): QueuedSet | undefined {
  if (!validField(field, text)) return
  const value = readField(field, text)
  if (field === 'load') return loadPatch(text ? value : null, hand)
  return field === 'time' ? { durationSeconds: value } : { reps: value }
}

export const hasLoad = (set: LoggedSet) => (set.kgPerHand ?? set.kg) != null

export function loadPatch(value: number | null, hand: boolean): QueuedSet {
  return hand && value != null ? { kgPerHand: value, kg: undefined } : { kg: value, kgPerHand: undefined }
}

// Whether an exercise counts its load per hand. Its own upcoming sets know best.
export function usesHands({ step, upcoming, recent, previous }: Pick<Member, 'step' | 'upcoming' | 'recent' | 'previous'>) {
  const loaded = upcoming.find(hasLoad)
  return loaded ? loaded.kgPerHand != null : step.perHand ?? [...recent, ...previous].find(hasLoad)?.kgPerHand != null
}

// Typed text that differs from the set it belongs to.
export function typedPatch(set: LoggedSet, entry: Entry) {
  const relabelled = entry.field === 'load' && !!entry.text && entry.hand !== (set.kgPerHand != null)
  return entry.text !== fieldText(set, entry.field) || relabelled ? fieldPatch(entry) : undefined
}

export function press(entry: Entry, key: string): Entry {
  const text = entry.fresh ? '' : entry.text
  const typed = key === 'back' ? text.slice(0, -1) : text + key
  if (entry.field === 'time') {
    const digits = typed.replace(/\D/g, '').replace(/^0+/, '').slice(-4).padStart(4, '0')
    return { ...entry, text: digits === '0000' ? '' : digits.slice(0, 2) + ':' + digits.slice(2), fresh: false }
  }
  if (key === 'back') return { ...entry, text: typed, fresh: false }
  if (key === '.' && text.includes('.')) return entry
  const next = key === '.' && !text ? '0.' : text === '0' && key !== '.' ? key : typed
  return next.length > 6 ? entry : { ...entry, text: next, fresh: false }
}

export const stepSize = (field: Field, hand: boolean) => field === 'load' ? hand ? 1 : 2.5 : field === 'time' ? 5 : 1

export function nudge(entry: Entry, by: number): Entry {
  const current = readField(entry.field, entry.text)
  const value = Math.max(entry.field === 'load' ? 0 : 1, Math.round(((Number.isNaN(current) ? 0 : current) + by) * 100) / 100)
  return { ...entry, text: entry.field === 'time' ? clock(value) : String(value), fresh: true }
}

const plates = [25, 20, 15, 10, 5, 2.5, 1.25]
export const bars = [20, 15, 10]

// The loads just below and above one the plates can't make.
export function loadable(total: number, bar: number) {
  const below = bar + Math.floor((total - bar) / 2.5) * 2.5
  return [below, below + 2.5]
}

export function platesPerSide(total: number, bar: number) {
  let left = (total - bar) / 2
  if (!(left >= 0)) return
  const side: number[] = []
  for (const plate of plates) {
    while (left >= plate) {
      side.push(plate)
      left -= plate
    }
  }
  return left ? undefined : side
}
