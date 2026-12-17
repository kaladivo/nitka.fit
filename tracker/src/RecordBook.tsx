import { useState } from 'react'
import { ScrollView, Text, View } from 'react-native'
import { readNote } from '../../shared/note'
import type { FitnessRecord, Measurement, Note } from '../../shared/types'
import { actual, dateText, type Entry, id, nameOf, statuses, timestamp, upsert, ymd } from './record'
import { Action, Field, Page, Row, styles, useDesktop } from './ui'

function noteTitle(item: Note) {
  try { return readNote(item).body.slice(0, 76) || 'Note' }
  catch { return item.content.slice(0, 76) || 'Note' }
}

export type Editor = { kind: 'profile' | 'goals' } | { kind: 'notes'; item?: Note } | { kind: 'measurements'; item?: Measurement }

function DocumentEditor({ editor, record, save, close }: {
  editor: Exclude<Editor, {kind: 'measurements'}>; record: FitnessRecord
  save: (record: FitnessRecord) => void; close: () => void
}) {
  const { kind } = editor
  const [text, setText] = useState(editor.kind === 'notes' ? editor.item?.content ?? '' : record[editor.kind])
  const [error, setError] = useState('')
  function submit() {
    if (editor.kind === 'notes') {
      const note = { ...editor.item ?? { id: id(), date: ymd() }, content: text }
      try {
        readNote(note)
      } catch {
        return setError('Check the note header. Keep the original ID and date.')
      }
      save({ ...record, notes: upsert(record.notes, note) })
    } else save({ ...record, [editor.kind]: text })
    close()
  }
  return <Page title={kind === 'notes' ? 'Note' : kind} onBack={close} label="Your record"
    footer={<>{!!error && <Text style={styles.hint}>{error}</Text>}
      <Action title="Save" icon="check" onPress={submit} disabled={kind === 'notes' && !text.trim()} /></>}>
    <Field label={{ notes: 'What did you notice?', profile: 'Preferences, equipment and schedule', goals: 'Priorities and milestones' }[kind]}
      value={text} onChangeText={setText} multiline style={{ minHeight: 260 }} />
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
  return <Page title="Measurement" label="Your record" onBack={close}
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

export default function RecordBook({ record, entries, save, open, editor, edit }: {
  editor?: Editor; edit: (editor?: Editor) => void
  record: FitnessRecord; entries: Entry[]; save: (record: FitnessRecord) => void; open: (item: Entry) => void
}) {
  const desktop = useDesktop()
  const close = () => edit(undefined)
  if (editor?.kind === 'measurements') return <ReadingEditor item={editor.item} close={close} submit={item => {
    save({ ...record, measurements: upsert(record.measurements, item) })
    close()
  }} />
  if (editor) return <DocumentEditor editor={editor} close={close} record={record} save={save} />

  const history = entries.filter(item => item.session).sort((a,b) =>
    b.date.localeCompare(a.date) || (b.session?.startedAt ?? '').localeCompare(a.session?.startedAt ?? ''))
  const profile = <View>
    <Row title="Profile" icon="user" onPress={() => edit({kind: 'profile'})} />
    <Row title="Goals" icon="target" onPress={() => edit({kind: 'goals'})} />
  </View>
  const sessions = <View>
    <Text style={styles.label}>Session history</Text>
    {history.length ? history.map(item => <Row key={item.session!.id}
      title={nameOf(item.activity)} detail={[dateText(item.date), statuses[item.session!.status], actual(item.session!)].filter(Boolean).join(' · ')}
      onPress={() => open(item)} />)
      : <Text style={[styles.detail, { marginTop: 12 }]}>Your sessions will appear here as you log them.</Text>}
  </View>
  const journal = <>
    <View>
      <Text style={styles.label}>Measurements</Text>
      <Row title="Add measurement" icon="plus" onPress={() => edit({kind: 'measurements'})} />
      {[...record.measurements].sort((a,b) => b.measuredAt.localeCompare(a.measuredAt)).map(item =>
        <Row title={item.metric + ' · ' + item.value + ' ' + item.unit} key={item.id}
          detail={dateText(item.measuredAt.slice(0, 10)) + ' · ' + item.measuredAt.slice(11, 16)}
          onPress={() => edit({kind: 'measurements', item})} />)}
    </View>
    <View>
      <Text style={styles.label}>Notes</Text>
      <Row title="Add note" icon="plus" onPress={() => edit({kind: 'notes'})} />
      {[...record.notes].sort((a,b) => b.date.localeCompare(a.date)).map(item =>
        <Row title={noteTitle(item)} key={item.id} detail={dateText(item.date)}
          onPress={() => edit({kind: 'notes', item})} />)}
    </View>
  </>
  return <ScrollView contentContainerStyle={[styles.page, desktop && styles.desktopPage]}>
    <Text style={[styles.title, desktop && styles.desktopTitle]} accessibilityRole="header">Record</Text>
    {desktop ? <View style={styles.columns}>
      <View style={styles.grow}>{sessions}</View>
      <View style={styles.aside}>
        {profile}
        {journal}
      </View>
    </View> : <>{profile}{sessions}{journal}</>}
  </ScrollView>
}
