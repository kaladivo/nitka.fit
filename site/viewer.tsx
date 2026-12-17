import { render } from 'preact'
import { useRef, useState } from 'preact/hooks'
import { getFitnessContext } from '../shared/format'
import { readNote } from '../shared/note'
import type { Activity, FitnessRecord, LoggedSet, Session } from '../shared/types'
import { asOf, importFiles, inspect, type Source } from './local'

declare const EXAMPLE_FILES: Source[]
const example = inspect(EXAMPLE_FILES)
const groups = {
  plans: 'Plans', sessions: 'Sessions', notes: 'Notes',
  measurements: 'Measurements', profile: 'Profile', goals: 'Goals',
}
type Group = keyof typeof groups
type Selection = Group | 'context'
type Open = (group: Selection, index?: number) => void
const kinds = Object.keys(groups) as Group[]
const first = (data: typeof example) => kinds.find(key => data.counts[key]) ?? 'plans'
const status = (item: Session) => item.status.replace('_', ' ')
const exerciseName = (name: string) => name.trim().toLowerCase()
const title = (text: string) => text[0].toUpperCase() + text.slice(1)
const calendar = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
})
const date = (value: string) => calendar.format(new Date(value))

function Target({ item }: {item: Activity}) {
  return <>
    <h3>{item.title || title(item.activity)} <small>{item.id}</small></h3>
    {item.targetMinutes != null && <p>{item.targetMinutes} min target</p>}
    {item.targetKm != null && <p>{item.targetKm} km target</p>}
    {item.exercises?.map(exercise => <p>
      {exercise.name} · {exercise.sets} × {Array.isArray(exercise.reps) ? exercise.reps.join('–') : exercise.reps} reps
      {exercise.restSec != null && ' · ' + exercise.restSec + ' s rest'}
      {exercise.rir != null && ' · RIR ' + exercise.rir}
      {exercise.superset && ' · Superset ' + exercise.superset}
      {exercise.notes && ' · ' + exercise.notes}
    </p>)}
    {item.notes && <p>{item.notes}</p>}
  </>
}

function load(set: LoggedSet) {
  if (set.kgPerHand != null) return set.kgPerHand + ' kg per hand × '
  return set.kg != null ? set.kg + ' kg × ' : ''
}

function SessionDetail({record, session, open}: {record: FitnessRecord; session: Session; open: Open}) {
  const plan = record.plans.find(p => p.activities.some(a => a.id === session.plannedActivityId))
  const activity = plan?.activities.find(a => a.id === session.plannedActivityId)
  const prescribed = new Set(activity?.exercises?.map(exercise => exerciseName(exercise.name)))
  const day = session.startedAt?.slice(0, 10) ?? activity?.date
  const seconds = session.durationSeconds
  return <>
    {plan && activity && <section>
      <button class="jump" onClick={() => open('plans', record.plans.indexOf(plan))}>← Plan · {activity.id}</button>
      <Target item={activity} />
    </section>}
    {!activity && session.plannedActivityId && <p>Unavailable activity · {session.plannedActivityId}</p>}
    <section>
      <div class="mono">{status(session)} · {session.id}</div>
      <h3>{title(session.activity)} {session.startedAt && <small>{session.startedAt.slice(11, 16)}</small>}</h3>
      {seconds != null && <p>{Math.floor(seconds / 60)} min {seconds % 60 ? seconds % 60 + ' s' : ''}</p>}
      {session.distanceKm != null && <p>{session.distanceKm} km</p>}
      {session.avgHr != null && <p>Average heart rate · {session.avgHr} bpm</p>}
      {session.rpe != null && <p>Effort · {session.rpe} / 10</p>}
      {session.exercises?.map(exercise => <div class="exercise">
        <strong>
          {exercise.name}
          {prescribed.size > 0 && !prescribed.has(exerciseName(exercise.name)) &&
            <span class="signal">Not in plan</span>}
        </strong>
        <div>{exercise.sets.map(set => <p>
          {set.isWarmup ? 'Warm-up · ' : ''}{load(set)}{set.reps} reps{set.rir != null && ' · RIR ' + set.rir}
        </p>)}</div>
        {exercise.notes && <p>{exercise.notes}</p>}
      </div>)}
      {session.notes && <p>{session.notes}</p>}
      {record.notes.map((note, i) => note.date === day &&
        <button class="jump" onClick={() => open('notes', i)}>Read note from this day · {note.id} →</button>)}
    </section>
  </>
}

function label(record: FitnessRecord, group: Group, index: number) {
  switch (group) {
    case 'plans': return 'Week of ' + date(record.plans[index].weekStart)
    case 'sessions': {
      const session = record.sessions[index]
      return title(session.activity) + ' · ' + (session.startedAt?.slice(0, 10) ?? 'Skipped') + ' · ' + session.id
    }
    case 'notes': {
      const note = record.notes[index]
      return date(note.date) + ' · ' + note.id
    }
    case 'measurements': {
      const item = record.measurements[index]
      return title(item.metric) + ' · ' + item.measuredAt.slice(0, 10) + ' · ' + item.id
    }
    default: return groups[group]
  }
}

function describe(record: FitnessRecord, group: Group, index: number, open: Open) {
  switch (group) {
    case 'plans': {
      const plan = record.plans[index]
      return {
        raw: plan,
        body: <>
          {plan.title && <h3>{plan.title}</h3>}
          {plan.focus && <p>{plan.focus}</p>}
          {plan.notes && <p>{plan.notes}</p>}
          {!plan.activities.length && <p>No activities scheduled.</p>}
          {plan.activities.map(item => <section>
            <div class="mono">{date(item.date)}</div>
            <Target item={item} />
            {record.sessions.map((session, i) => session.plannedActivityId === item.id &&
              <button class="jump" onClick={() => open('sessions', i)}>
                <small>{title(status(session))}</small> · View session {session.id} →
              </button>)}
            {!record.sessions.some(s => s.plannedActivityId === item.id) && <small>Planned</small>}
          </section>)}
        </>
      }
    }
    case 'sessions': {
      const session = record.sessions[index]
      return {
        raw: session, body: <SessionDetail {...{ record, session, open }} />
      }
    }
    case 'notes': {
      const note = record.notes[index]
      const { body, author } = readNote(note)
      return {
        raw: note.content,
        body: <>{author && <div class="mono">{author}</div>}<p>{body}</p></>
      }
    }
    case 'measurements': {
      const item = record.measurements[index]
      return {
        raw: item, body: <>
          <div class="mono">{item.measuredAt}</div>
          <h3>{item.value} {item.unit}</h3>
          {item.notes && <p>{item.notes}</p>}
        </>
      }
    }
    default:
      return {
        raw: record[group],
        body: <p>{record[group].replace(/^# (Profile|Goals)\r?\n/i, '').trim() || 'Empty document'}</p>
      }
  }
}

function Context({ record }: {record: FitnessRecord}) {
  const [day, choose] = useState(asOf(record))
  return <>
    <div class="file-title">
      <h2>CONTEXT.md</h2>
      <label>As of <input type="date" value={day} onChange={event => {
        if (event.currentTarget.value) choose(event.currentTarget.value)
      }} /></label>
    </div>
    <p>Generated here from the open files. No assistant receives this view.</p>
    <pre class="raw">{getFitnessContext(record, day)}</pre>
  </>
}

const initial = location.hash.slice(1)
function Viewer() {
  const [data, setData] = useState(initial === 'import' ? null : example)
  const [group, setGroup] = useState<Selection>(kinds.find(key => key === initial) ?? (initial === 'context' ? 'context' : first(example)))
  const [index, setIndex] = useState(0)
  const [source, setSource] = useState(false)
  const [busy, setBusy] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const panel = useRef<HTMLElement>(null)
  const open: Open = (key, next = 0) => {
    setIndex(next)
    setGroup(key)
    setSource(false)
    if (panel.current && panel.current.getBoundingClientRect().top < 0) panel.current.scrollIntoView()
  }
  function show(next: typeof data) {
    setData(next)
    open(next ? first(next) : 'plans')
  }

  const item = data && group !== 'context' && data.counts[group] ? describe(data.record, group, index, open) : null
  return <>
    <div class="toolbar">
      <p>Read-only. Your files stay in this browser.</p>
      <input hidden ref={picker} type="file" accept=".zip,.md,.json" multiple onChange={async event => {
        const input = event.currentTarget
        const files = Array.from(input.files ?? [])
        if (!files.length) return
        input.value = ''
        setBusy(true)
        try { show(await importFiles(files)) } finally { setBusy(false) }
      }}/>
      <button class="button primary" disabled={busy} onClick={() => picker.current?.click()}>{busy ? 'Opening…' : 'Open files'}</button>
      {data !== example && <button class="button" disabled={busy} onClick={() => show(example)}>Try example</button>}
      {data && <button disabled={busy} onClick={() => show(null)}>Clear</button>}
    </div>
    {!data && <div class="empty">
      <h2>Open a fitness record</h2>
      <p>Choose an export ZIP or select several Markdown and JSON files together. Opening a new selection replaces the current one.</p>
    </div>}
    {data && <>
      <div class="dataset">
        <strong>{data === example ? 'Fictional example' : 'Local files'}</strong>
        <span>{data.total} {data.total === 1 ? 'record' : 'records'}</span>
        {data === example && <a href="/example.zip" download>Download ZIP ↓</a>}
      </div>
      {data.errors.length > 0 && <div role="alert">
        <strong>Check these files</strong>
        {data.errors.map(problem => <p>{problem}</p>)}
      </div>}
      {!data.total ? <p>No readable records. Choose a Nitka ZIP or v1 files.</p> :
      <div class="explorer">
        <nav aria-label="Record types">
          {kinds.map(key => <button disabled={!data.counts[key]} aria-pressed={group === key} onClick={() => open(key)}>
            {groups[key]} <span>{data.counts[key]}</span>
          </button>)}
          <button aria-pressed={group === 'context'} onClick={() => open('context')}>Agent context</button>
        </nav>
        <section class="panel" ref={panel} aria-live="polite">
          {group === 'context' ? <Context key={data === example ? 'example' : 'local'} record={data.record}/> : item && <>
            <div class="file-title">
              <h2 class={data.counts[group] > 1 ? 'visually-hidden' : undefined}>{label(data.record, group, index)}</h2>
              {data.counts[group] > 1 &&
                <select aria-label={'Choose from ' + groups[group]} value={index} onChange={e => open(group, Number(e.currentTarget.value))}>
                  {Array.from({ length: data.counts[group] }, (_, i) =>
                    <option value={i}>{label(data.record, group, i)}</option>)}
                </select>}
              <button aria-pressed={source} onClick={() => setSource(!source)}>{source ? 'Show record' : 'View source'}</button>
            </div>
            {source ? <pre class="raw">{typeof item.raw === 'string' ? item.raw : JSON.stringify(item.raw, null, 2)}</pre>
              : <div class="record">{item.body}</div>}
          </>}
        </section>
      </div>}
    </>}
  </>
}

render(<Viewer />, document.getElementById('viewer')!)
