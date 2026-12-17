import { render } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { duration, getFitnessContext } from '../shared/format'
import { readNote } from '../shared/note'
import type { Activity, FitnessRecord, LoggedSet, Session } from '../shared/types'
import { isViewerKey, readEvolu } from '../sync/reader.ts'
import { asOf, importFiles, inspect, inspectEvolu, inspectText, type Source } from './local'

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

const shortId = (id: string) => id.length > 14 ? id.slice(0, 8) + '…' : id
function reference(id: string) {
  return id === shortId(id) ? id : <span title={id}><span aria-hidden="true">{shortId(id)}</span><span class="visually-hidden">{id}</span></span>
}

function Target({ item }: {item: Activity}) {
  return <>
    <h3>{item.title || title(item.activity)} <small>{reference(item.id)}</small></h3>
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
  const seconds = session.status === 'completed' ? session.durationSeconds : undefined
  return <>
    {plan && activity && <section>
      <button class="jump" onClick={() => open('plans', record.plans.indexOf(plan))}>← Plan · {reference(activity.id)}</button>
      <Target item={activity} />
    </section>}
    {!activity && session.plannedActivityId && <p>Unavailable activity · {reference(session.plannedActivityId)}</p>}
    <section>
      <div class="mono">{status(session)} · {reference(session.id)}</div>
      <h3>{title(session.activity)} {session.startedAt && <small>{session.startedAt.slice(11, 16)}</small>}</h3>
      {seconds != null && <p>{duration(seconds)}</p>}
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
        <button class="jump" onClick={() => open('notes', i)}>Read note from this day · {reference(note.id)} →</button>)}
    </section>
  </>
}

function label(record: FitnessRecord, group: Group, index: number, formatId = shortId) {
  switch (group) {
    case 'plans': return 'Week of ' + date(record.plans[index].weekStart)
    case 'sessions': {
      const session = record.sessions[index]
      return title(session.activity) + ' · ' + (session.startedAt?.slice(0, 10) ?? 'Skipped') + ' · ' + formatId(session.id)
    }
    case 'notes': {
      const note = record.notes[index]
      return date(note.date) + ' · ' + formatId(note.id)
    }
    case 'measurements': {
      const item = record.measurements[index]
      return title(item.metric) + ' · ' + item.measuredAt.slice(0, 10) + ' · ' + formatId(item.id)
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
                <small>{title(status(session))}</small> · View session {reference(session.id)} →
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
    <p>Generated here from the open record. No assistant receives this view.</p>
    <pre class="raw">{getFitnessContext(record, day)}</pre>
  </>
}

const initial = location.hash.slice(1)
type Mode = 'evolu' | 'paste'
type Dataset = typeof example
type Opened = (next: Dataset | null, label: string) => void

function ImportPanel({ mode, done, close }: { mode: Mode; done: Opened; close: () => void }) {
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const key = useRef<HTMLInputElement>(null)
  const text = useRef<HTMLTextAreaElement>(null)
  const filename = useRef<HTMLInputElement>(null)

  useEffect(() => {
    function clear() {
      if (key.current) key.current.value = ''
    }
    window.addEventListener('pagehide', clear)
    return () => window.removeEventListener('pagehide', clear)
  }, [])

  async function fromEvolu() {
    if (!key.current || busy) return
    const value = key.current.value.trim()
    key.current.value = ''
    if (!isViewerKey(value)) {
      setProblem('Use the viewer key from Protocol explorer. Never enter your recovery secret or phrase.')
      key.current.focus()
      return
    }
    setProblem('')
    setBusy(true)
    try {
      const record = await readEvolu(value)
      if (!key.current) return
      let data: Dataset
      try { data = inspectEvolu(record) } catch {
        setProblem('This record contains invalid data. Open an export ZIP to check the individual files.')
        return
      }
      if (data.total) done(data, 'Evolu snapshot')
      else setProblem('No synced records found. Open Nitka online, let it sync and try again.')
    } catch {
      setProblem('Couldn’t open your record. Check your viewer key and internet connection.')
    } finally { setBusy(false) }
  }

  function fromText() {
    try {
      done(inspectText(text.current!.value, filename.current!.value), 'Pasted file')
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Couldn’t read this file.')
    }
  }

  return <section class="import-panel">
    <div>
      {mode === 'evolu' ? <>
        <h2>Open from Evolu</h2>
        <p>In the <a href="https://app.nitka.fit/" target="_blank" rel="noopener noreferrer">Nitka tracker</a>, go to Settings → Connections → Protocol explorer and copy your viewer key.</p>
        <p>Keep the key private. Anyone with it can read future updates too. This browser decrypts a snapshot from your sync relays without saving the key.</p>
      </> : <>
        <h2>Paste one file</h2>
        <p>Paste a plan, session, measurement or Markdown document. Add the filename if the content doesn’t identify it.</p>
        <p>To follow links across several files, choose Open files and select them together.</p>
      </>}
    </div>
    <div class="import-fields">
      {mode === 'evolu' ? <label>Viewer key
        <input ref={key} type="password" autoComplete="one-time-code" data-1p-ignore="true" data-lpignore="true" autoCapitalize="off" spellcheck={false} disabled={busy}
          placeholder="Paste your viewer key" onKeyDown={e => { if (e.key === 'Enter') fromEvolu() }} />
      </label> : <>
        <label>Markdown or JSON
          <textarea ref={text} autoComplete="off" spellcheck={false} rows={6} placeholder="Paste file contents" />
        </label>
        <label>Filename (optional)
          <input ref={filename} autoComplete="off" autoCapitalize="off" spellcheck={false} placeholder="e.g. GOALS.md" />
        </label>
      </>}
      {problem && <p role="alert">{problem}</p>}
      <div>
        <button class="button primary" disabled={busy} onClick={mode === 'evolu' ? fromEvolu : fromText}>
          {busy ? 'Opening…' : 'Open record'}
        </button>
        <button onClick={close}>Cancel</button>
      </div>
    </div>
  </section>
}

function Viewer() {
  const start = initial === 'evolu' || initial === 'paste' ? initial : undefined
  const [mode, setMode] = useState<Mode | undefined>(start)
  const [data, setData] = useState<Dataset | null>(start || initial === 'import' ? null : example)
  const [dataset, setDataset] = useState('Fictional example')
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
  const show: Opened = (next, label) => {
    setMode(undefined)
    setDataset(label)
    setData(next)
    open(next ? first(next) : 'plans')
  }

  async function fromFiles(files: File[]) {
    if (!files.length) return
    setMode(undefined)
    setBusy(true)
    try { show(await importFiles(files), 'Local files') } finally { setBusy(false) }
  }

  useEffect(() => {
    if (busy || mode === 'evolu') return
    function paste(event: ClipboardEvent) {
      const files = Array.from(event.clipboardData?.files ?? []).filter(file => /\.(zip|md|json)$/i.test(file.name))
      if (!files.length) return
      event.preventDefault()
      fromFiles(files)
    }
    document.addEventListener('paste', paste)
    return () => document.removeEventListener('paste', paste)
  }, [busy, mode])

  const item = data && group !== 'context' && data.counts[group] ? describe(data.record, group, index, open) : null
  return <>
    <div class="toolbar">
      <p>Read-only. Files stay in this browser.</p>
      <input hidden ref={picker} type="file" accept=".zip,.md,.json" multiple onChange={event => {
        const input = event.currentTarget
        fromFiles(Array.from(input.files ?? []))
        input.value = ''
      }}/>
      <button class="button primary" disabled={busy} onClick={() => picker.current?.click()}>{busy ? 'Opening…' : 'Open files'}</button>
      <button class="button" disabled={busy} aria-expanded={mode === 'paste'} onClick={() => setMode(mode === 'paste' ? undefined : 'paste')}>Paste text</button>
      <button class="button" disabled={busy} aria-expanded={mode === 'evolu'} onClick={() => setMode(mode === 'evolu' ? undefined : 'evolu')}>From Evolu</button>
    </div>
    {mode ? <ImportPanel key={mode} mode={mode} close={() => setMode(undefined)} done={show} /> :
    !data ? <div class="empty">
      <h2>Open a fitness record</h2>
      <p>Choose an export ZIP or several Markdown and JSON files together. You can also paste one file or open a synced record from Evolu.</p>
      <button class="inline" onClick={() => show(example, 'Fictional example')}>Try example →</button>
    </div> : <>
      <div class="dataset">
        <strong>{dataset}</strong>
        <span>{data.total} {data.total === 1 ? 'record' : 'records'}</span>
        {data === example ? <a href="/example.zip" download>Download ZIP ↓</a> :
          <button onClick={() => show(example, 'Fictional example')}>Try example</button>}
        <button onClick={() => show(null, '')}>Clear</button>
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
              <h2 title={label(data.record, group, index, String)} class={data.counts[group] > 1 ? 'visually-hidden' : undefined}>{label(data.record, group, index)}</h2>
              {data.counts[group] > 1 &&
                <select aria-label={'Choose from ' + groups[group]} value={index} onChange={e => open(group, Number(e.currentTarget.value))}>
                  {Array.from({ length: data.counts[group] }, (_, i) =>
                    <option value={i} title={label(data.record, group, i, String)}>{label(data.record, group, i)}</option>)}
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
