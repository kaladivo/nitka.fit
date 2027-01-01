import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { monday } from '../shared/dates'
import { shoppingList } from '../shared/food'
import { readNote } from '../shared/note'
import type { FitnessRecord } from '../shared/types'

export type Collection = Exclude<keyof FitnessRecord, 'profile' | 'goals'>
const calendar = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
})
const labels: Partial<Record<Collection, string>> = { food: 'food entries', shopping: 'shopping weeks' }
export const date = (value: string) => calendar.format(new Date(value.slice(0, 10)))
export const title = (text: string) => text[0].toUpperCase() + text.slice(1)
export const join = (...parts: (string | number | undefined | false)[]) => parts.filter(Boolean).join(' · ')
export const count = (n: number, one: string, many = one + 's') => n + ' ' + (n === 1 ? one : many)
const shortId = (id: string) => id.length > 14 ? id.slice(0, 8) + '…' : id
export function reference(id: string) {
  return id === shortId(id) ? id : <span title={id}><span aria-hidden="true">{shortId(id)}</span><span class="visually-hidden">{id}</span></span>
}

/** The list is derived, so a week of planned meals has one even before any shopping item is stored. */
export function shoppingWeeks({ shopping, meals }: FitnessRecord) {
  return [...new Set([...shopping.map(item => item.weekStart), ...meals.map(meal => monday(meal.date))])].sort().reverse()
}

type Row = { id: string; name: string; day?: string; detail?: string }
function rows(record: FitnessRecord, group: Collection): Row[] {
  switch (group) {
    case 'plans': return record.plans.map(p => ({
      id: p.id, name: p.title || p.focus || 'Weekly plan', day: p.weekStart,
    }))
    case 'notes': return record.notes.map(note => {
      const first = readNote(note).body.trimStart().split(/\r?\n/, 1)[0].slice(0, 160)
      const name = first.replace(/^#{1,6}\s+/, '').replace(/(\*\*|__|`)/g, '').trim()
      return { id: note.id, name: name || note.id, day: note.date }
    })
    case 'sessions': {
      const activities = new Map(record.plans.flatMap(p => p.activities.map(a => [a.id, a] as const)))
      return record.sessions.map(s => {
        const plan = activities.get(s.plannedActivityId ?? '')
        return {
          id: s.id, name: (plan?.title || title(s.activity)) + ' · ' + s.status.replace('_', ' '),
          day: s.status === 'skipped' ? plan?.date : s.startedAt,
        }
      })
    }
    case 'measurements': return record.measurements.map(m => ({
      id: m.id, name: title(m.metric) + ' · ' + m.value + ' ' + m.unit, day: m.measuredAt,
    }))
    case 'recipes': return record.recipes.map(({ id, name, servings }) => ({ id, name, detail: count(servings, 'serving') }))
    case 'meals': return record.meals.map(({ id, name, slot, date, proposed }) => ({
      id, name: join(slot && title(slot), name, proposed && 'proposed'), day: date,
    }))
    case 'food': return record.food.map(({ id, name, kcal, eatenAt }) => ({
      id, name: join(name, kcal === undefined ? 'calories unknown' : kcal + ' kcal'), day: eatenAt,
    }))
    case 'shopping': return shoppingWeeks(record).map(week => ({
      id: week, day: week, name: shoppingList(record, week).map(line => line.name).join(', ') || 'Nothing on the list',
    }))
  }
}

function List({ record, group, label, index, select }: {
  record: FitnessRecord; group: Collection; label: string; index: number; select: (i: number) => void
}) {
  const [query, search] = useState('')
  const input = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => {
    input.current?.focus({ preventScroll: true })
  }, [])
  const items = useMemo(() => rows(record, group).map(({ id, name, day, detail }, i) => {
    const when = detail ?? (day ? date(day) + (day.length > 10 ? ' · ' + day.slice(11, 16) : '') : 'Undated')
    return { id, name, when, i, terms: [name, when, day, id].join(' ').toLowerCase() }
  }), [record, group])
  const needle = query.trim().toLowerCase()
  const results = items.filter(item => item.terms.includes(needle))
  return <div id="record-list">
    <input type="search" ref={input} autoComplete="off" spellcheck={false} aria-label={'Search ' + label}
      placeholder={'Search ' + label} value={query} onInput={event => search(event.currentTarget.value)}
      onKeyDown={event => { if (event.key === 'Enter' && results.length === 1) { event.preventDefault(); select(results[0].i) } }} />
    <div class="results">
      {results.map(({ id, name, when, i }) => <button key={id} title={id}
        aria-current={index === i ? 'true' : undefined} onClick={() => select(i)}>
        <span>{name}</span><small>{when}</small>
      </button>)}
      {!results.length && <p role="status">No matching {label}.</p>}
    </div>
  </div>
}

export function RecordBrowser({ record, group, index, choose }: {
  record: FitnessRecord; group: Collection; index: number; choose: (i: number) => void
}) {
  const [expanded, expand] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const size = group === 'shopping' ? shoppingWeeks(record).length : record[group].length
  const label = labels[group] ?? group
  const singular = label.replace(/ies$/, 'ys').slice(0, -1)
  function close() {
    expand(false)
    trigger.current?.focus({ preventScroll: true })
  }
  if (size < 2) return null
  return <div class="browse" onKeyDown={event => {
    if (expanded && event.key === 'Escape') { event.preventDefault(); close() }
  }}>
    <div class="browse-bar">
      <button ref={trigger} aria-expanded={expanded} aria-controls={expanded ? 'record-list' : undefined} onClick={() => expand(!expanded)}>
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
          <path d="M1 4h2m3 0h13M1 10h2m3 0h13M1 16h2m3 0h13" />
        </svg>
        All {label}
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m5 8 5 5 5-5" /></svg>
      </button>
      <div>
        <button aria-label={'Previous ' + singular} disabled={!index} onClick={() => { expand(false); choose(index - 1) }}>←</button>
        <small aria-live="polite">{index + 1} / {size}</small>
        <button aria-label={'Next ' + singular} disabled={index === size - 1} onClick={() => { expand(false); choose(index + 1) }}>→</button>
      </div>
    </div>
    {expanded && <List {...{ record, group, label, index }} select={i => { close(); choose(i) }} />}
  </div>
}
