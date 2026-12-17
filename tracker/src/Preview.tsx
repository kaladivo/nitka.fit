import { useState } from 'react'
import { Text, View } from 'react-native'
import type { Activity, Session } from '../../shared/types'
import { actual, dateText, nameOf, setText, target, type Entry } from './record'
import { statuses } from './Home'
import { Action, Mark, Page, Row, styles } from './ui'

function Plan({ item }: {item: Activity}) {
  return <View style={{gap: 11}}>
    <Text style={styles.label}>Plan · {dateText(item.date)}</Text>
    {!!target(item) && <Text style={styles.body}>{target(item)}</Text>}
    {item.exercises?.map((e, i) => <View key={i} style={[styles.rule, {paddingVertical: 8, gap: 4}]}>
      <Text style={styles.strong}>{e.name}</Text>
      <Text style={styles.detail}>{[
        e.sets + ' × ' + (Array.isArray(e.reps) ? e.reps.join('–') : e.reps) + ' reps',
        e.restSec !== undefined && e.restSec + ' s rest',
        e.rir !== undefined && e.rir + ' RIR',
        e.superset && 'Superset ' + e.superset,
      ].filter(Boolean).join(' · ')}</Text>
      {!!e.notes && <Text style={styles.detail}>{e.notes}</Text>}
    </View>)}
    {!!item.notes && <Text style={styles.body}>{item.notes}</Text>}
  </View>
}

function Result({ session }: {session: Session}) {
  return <View style={{gap: 10}}>
    <View style={styles.spread}>
      <View style={styles.grow}>
        <Text style={styles.label}>{statuses[session.status]}</Text>
        {!!actual(session) && <Text style={styles.heading}>{actual(session)}</Text>}
      </View>
      <Mark size={51} />
    </View>
    {session.avgHr !== undefined && <Text style={styles.body}>{session.avgHr} bpm average</Text>}
    {session.rpe !== undefined && <Text style={styles.body}>Effort {session.rpe}/10</Text>}
    {session.exercises?.map((e, i) => <View key={i} style={[styles.rule, { gap: 4, paddingVertical: 7 }]}>
      <Text style={styles.strong}>{e.name}</Text>
      {e.sets.map((set, j) => <Text style={styles.body} key={j}>{setText(set)}</Text>)}
      {!!e.notes && <Text style={styles.detail}>{e.notes}</Text>}
    </View>)}
    {!!session.notes && <Text style={styles.body}>{session.notes}</Text>}
  </View>
}

export default function Preview({ entry, onBack, start, edit, skip, undo }: {
  entry: Entry; onBack: () => void; start: () => void; edit: () => void; skip: () => void; undo: () => void
}) {
  const { activity, session, date } = entry
  const [confirm, setConfirm] = useState(false)
  const footer = !session || session.status === 'in_progress'
    ? <Action title={session ? 'Resume session' : 'Start session'} icon="play" onPress={start} />
    : session.status === 'skipped' ? <Action title="Undo skip" icon="rotate-ccw" onPress={undo} /> : null
  return <Page title={nameOf(activity)} onBack={onBack} label={dateText(date)} footer={footer}>
    {session && <Result session={session} />}
    {(!session || session.plannedActivityId) && <Plan item={activity} />}
    {!session && <View>
      <Row title="Edit or move" icon="edit-2" onPress={edit} />
      {confirm ? <View style={{ gap: 12, marginTop: 15 }}>
        <Text style={styles.body}>Mark this activity as skipped? You can undo it later.</Text>
        <Action title="Confirm skip" tone="dark" onPress={skip} />
        <Action title="Cancel" tone="outline" onPress={() => setConfirm(false)} />
      </View> : <Row title="Skip activity" icon="skip-forward" onPress={() => setConfirm(true)} />}
    </View>}
  </Page>
}
