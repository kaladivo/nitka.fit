import { useState } from 'react'
import { ScrollView, Text, View } from 'react-native'
import { latestMeasurements, measurementOrder } from '../../shared/format'
import { readNote } from '../../shared/note'
import type { FitnessRecord, Measurement } from '../../shared/types'
import { documentView, notePreview, noteText } from './markdown'
import { ExerciseLibrary } from './exercises/Search'
import { actual, dateText, type Entry, id, nameOf, statuses, timestamp, upsert, ymd } from './record'
import { Action, colors, Field, Icon, Page, Row, styles, Tap, useDesktop } from './ui'

type DocumentPage = ({ kind: 'profile' | 'goals' } | { kind: 'notes'; id?: string }) & { editing?: boolean }
export type RecordPage = DocumentPage | { kind: 'library' } | { kind: 'sessions' } | { kind: 'history' }
  | { kind: 'measurement'; id?: string }

type Navigate = (page?: RecordPage, mode?: 'replace' | 'finish') => void

const labels = { profile: 'Profile', goals: 'Goals', notes: 'Note' }
const prompts = { profile: 'Preferences, equipment and schedule', goals: 'Priorities and milestones', notes: 'What did you notice?' }
const fullDate = (date: string) => dateText(date, { day: 'numeric', month: 'short', year: 'numeric' })
const readingTime = (at: string) => fullDate(at.slice(0, 10)) + ' · ' + at.slice(11, 16)

function Document({ page, record, save, navigate }: {
  page: DocumentPage; record: FitnessRecord; save: (record: FitnessRecord) => void; navigate: Navigate
}) {
  const note = page.kind === 'notes' ? record.notes.find(n => n.id === page.id) : undefined
  const source = note && noteText(note)
  const body = page.kind === 'notes' ? source?.body ?? '' : record[page.kind]
  const [draft, setDraft] = useState<string | undefined>(() => page.editing || (!note && !body.trim()) ? body : undefined)
  const [error, setError] = useState('')
  const label = labels[page.kind]
  const close = () => navigate()
  if (page.kind === 'notes' && page.id && !note) return <Page title="Note" onBack={close}>
    <Text style={styles.detail}>This note is no longer available.</Text>
  </Page>

  if (draft === undefined) {
    const { title, content } = documentView(body, label)
    return <Page key="read" title={title} onBack={close} action={
      <Tap label="Edit" onPress={() => navigate({ ...page, editing: true })} style={{ ...styles.row, minHeight: 44, gap: 7 }}>
        <Icon name="edit-2" size={16} /><Text style={styles.strong}>Edit</Text>
      </Tap>
    }>
      {note && <Text style={styles.label}>{[fullDate(note.date), source?.author].filter(Boolean).join(' · ')}</Text>}
      {source?.invalid ? <Text style={styles.hint}>This note has an invalid header. Edit it to check the ID and date.</Text> : content}
    </Page>
  }

  function submit(text: string) {
    if (page.kind === 'notes') {
      const item = { ...note ?? { id: id(), date: ymd() }, content: (source?.header ?? '') + text }
      try { readNote(item) }
      catch { return setError('Check the note header. Keep the original ID and date.') }
      save({ ...record, notes: upsert(record.notes, item) })
      if (page.editing) close()
      else navigate({ kind: 'notes', id: item.id }, 'replace')
    } else {
      save({ ...record, [page.kind]: text })
      if (!text.trim()) navigate(undefined, 'finish')
      else if (page.editing) close()
      else setDraft(undefined)
    }
  }
  return <Page key="edit" title={label} label="Your record" onBack={close} footer={<>{!!error && <Text accessibilityRole="alert" style={styles.hint}>{error}</Text>}
    <Action title="Save" icon="check" onPress={() => submit(draft)} disabled={page.kind === 'notes' && !draft.trim()} /></>}>
    <Field label={prompts[page.kind]} value={draft} onChangeText={setDraft} multiline style={{ minHeight: 300 }} />
    <Text style={styles.detail}>You can write in Markdown. Connected assistants can read and update this text.</Text>
  </Page>
}

function ReadingEditor({ item, submit, close }: {
  item?: Measurement; submit: (item: Measurement) => void; close: () => void
}) {
  const [metric, setMetric] = useState(item?.metric ?? '')
  const [value, setValue] = useState(String(item?.value ?? ''))
  const [unit, setUnit] = useState(item?.unit ?? '')
  const [notes, setNotes] = useState(item?.notes ?? '')
  const reading = Number(value.replace(',', '.'))
  return <Page title="Measurement" label={item ? readingTime(item.measuredAt) : 'Your record'} onBack={close}
    footer={<Action title="Save measurement" icon="check"
      disabled={!metric.trim() || !unit.trim() || !value.trim() || !Number.isFinite(reading)}
      onPress={() => submit({
        ...item ?? { version: 1, id: id(), measuredAt: timestamp() },
        metric: metric.trim(), value: reading, unit: unit.trim(), notes: notes.trim() || undefined,
      })} />}>
    <Field label="Metric" placeholder="Bodyweight" value={metric} onChangeText={setMetric} />
    <View style={styles.row}>
      <View style={styles.grow}><Field label="Value" inputMode="decimal" value={value} onChangeText={setValue} placeholder="72.5" /></View>
      <View style={styles.grow}><Field label="Unit" value={unit} onChangeText={setUnit} placeholder="kg" /></View>
    </View>
    <Field label="Notes" value={notes} onChangeText={setNotes} multiline />
  </Page>
}

function Section({ title, add, onPress }: { title: string; add: string; onPress: () => void }) {
  return <View style={[styles.spread, { borderBottomWidth: 1, borderColor: colors.ink, paddingBottom: 4 }]}>
    <Text accessibilityRole="header" style={[styles.heading, styles.grow]}>{title}</Text>
    <Tap label={add} onPress={onPress} style={{ ...styles.touch, marginRight: -6 }}>
      <Icon name="plus" size={22} />
    </Tap>
  </View>
}

function Reading({ item, onPress, history }: { item: Measurement; onPress: () => void; history?: boolean }) {
  const date = history ? readingTime(item.measuredAt) : fullDate(item.measuredAt.slice(0, 10))
  return <Tap onPress={onPress} label={[item.metric, item.value, item.unit, date].join(' ')}
    style={{ ...styles.row, ...styles.rule, paddingVertical: 13 }}>
    <View style={styles.grow}>
      <Text style={styles.strong}>{item.metric}</Text>
      <Text style={styles.detail}>{date}</Text>
    </View>
    <View style={{ ...styles.row, alignItems: 'baseline', gap: 5, maxWidth: '50%', flexWrap: 'wrap' }}>
      <Text style={styles.heading}>{item.value}</Text>
      <Text style={styles.strong}>{item.unit}</Text>
    </View>
    <Icon name="chevron-right" size={18} color={colors.muted} />
  </Tap>
}

export default function RecordBook({ record, entries, save, open, page, navigate }: {
  page?: RecordPage; navigate: Navigate
  record: FitnessRecord; entries: Entry[]; save: (record: FitnessRecord) => void; open: (item: Entry) => void
}) {
  const desktop = useDesktop()
  const close = () => navigate()
  if (page?.kind === 'library') return <ExerciseLibrary close={close} />
  if (page?.kind === 'sessions') {
    const history = entries.filter(item => item.session).sort((a, b) =>
      b.date.localeCompare(a.date) || (b.session?.startedAt ?? '').localeCompare(a.session?.startedAt ?? ''))
    return <Page title="Session history" label="Record" onBack={close}>
      <View>{history.length ? history.map(item => <Row key={item.session!.id}
        title={nameOf(item.activity)} detail={[fullDate(item.date), statuses[item.session!.status], actual(item.session!)].filter(Boolean).join(' · ')}
        onPress={() => open(item)} />)
        : <Text style={styles.detail}>Your sessions will appear here as you log them.</Text>}</View>
    </Page>
  }
  if (page?.kind === 'history') return <Page title="Measurement history" label="Record" onBack={close}>
    <View>{[...record.measurements].sort(measurementOrder).reverse().map(item =>
      <Reading key={item.id} item={item} history onPress={() => navigate({ kind: 'measurement', id: item.id })} />)}</View>
  </Page>
  if (page?.kind === 'measurement') {
    const reading = record.measurements.find(item => item.id === page.id)
    if (page.id && !reading) return <Page title="Measurement" onBack={close}>
      <Text style={styles.detail}>This measurement is no longer available.</Text>
    </Page>
    return <ReadingEditor key={page.id} item={reading} close={close} submit={item => {
      save({ ...record, measurements: upsert(record.measurements, item) })
      close()
    }} />
  }
  if (page) return <Document key={JSON.stringify(page)} page={page} navigate={navigate} record={record} save={save} />

  const links = <View>
    <View style={!desktop && { ...styles.row, gap: 20 }}>
      <View style={!desktop && styles.grow}><Row title="Profile" icon="user" onPress={() => navigate({ kind: 'profile' })} /></View>
      <View style={!desktop && styles.grow}><Row title="Goals" icon="target" onPress={() => navigate({ kind: 'goals' })} /></View>
    </View>
    <Row title="Exercise library" icon="layers" onPress={() => navigate({ kind: 'library' })} />
    <Row title="Session history" icon="clock" onPress={() => navigate({ kind: 'sessions' })} />
  </View>
  const latest = latestMeasurements(record.measurements).reverse()
  const measurements = <View>
    <Section title="Measurements" add="Add measurement" onPress={() => navigate({ kind: 'measurement' })} />
    {latest.map(item => <Reading key={item.id} item={item} onPress={() => navigate({ kind: 'measurement', id: item.id })} />)}
    {!latest.length && <Text style={[styles.detail, { paddingTop: 12 }]}>Add a measurement to track your progress.</Text>}
    {latest.length < record.measurements.length &&
      <Row title="Measurement history" icon="clock" onPress={() => navigate({ kind: 'history' })} />}
  </View>
  const notes = <View>
    <Section title="Notes" add="Add note" onPress={() => navigate({ kind: 'notes' })} />
    {[...record.notes].sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id)).map(item =>
      <Row title={notePreview(item)} key={item.id} detail={fullDate(item.date)}
        onPress={() => navigate({ kind: 'notes', id: item.id })} />)}
    {!record.notes.length && <Text style={[styles.detail, { paddingTop: 12 }]}>Add a note about your training or recovery.</Text>}
  </View>
  return <ScrollView contentContainerStyle={[styles.page, desktop && styles.desktopPage]}>
    <Text style={[styles.title, desktop && styles.desktopTitle]} accessibilityRole="header">Record</Text>
    {desktop ? <View style={styles.columns}>
      <View style={styles.grow}>{notes}</View>
      <View style={[styles.aside, { width: '38%', maxWidth: 420 }]}>{measurements}{links}</View>
    </View> : <>{links}{measurements}{notes}</>}
  </ScrollView>
}
