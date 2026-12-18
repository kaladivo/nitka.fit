import { useState } from 'react'
import { Text, View } from 'react-native'
import type { Session } from '../../shared/types'
import { ExerciseLink } from './exercises/Details'
import { actual, dateText, nameOf, setText, statuses, type Entry } from './record'
import { Action, Mark, Page, Row, styles, useDesktop } from './ui'

function Plan({ activity, date, session }: Entry) {
  const { targetKm, targetMinutes, exercises, notes } = activity
  const goal = targetKm ?? targetMinutes
  return <View style={{ gap: 12 }}>
    <Text style={styles.label}>{activity.date === date ? 'Plan' : 'Planned for ' + dateText(activity.date)}</Text>
    {!!goal && <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 7, flexWrap: 'wrap' }}>
      <Text style={session || exercises?.length ? styles.heading : [styles.title, { fontSize: 84, lineHeight: 86 }]}>
        {goal}
      </Text>
      <Text style={styles.strong}>{targetKm ? 'km' : 'min'}</Text>
      {!!targetKm && !!targetMinutes && <Text style={styles.body}>in {targetMinutes} min</Text>}
    </View>}
    {exercises?.map((e, i) => {
      const details = [
        e.restSec !== undefined && e.restSec + ' s rest',
        e.rir !== undefined && e.rir + ' RIR',
        e.superset && 'Superset ' + e.superset,
      ].filter(Boolean).join(' · ')
      return <View key={i} style={[styles.rule, { paddingBottom: 14, gap: 5 }]}>
        <View style={styles.spread}>
          <ExerciseLink name={e.name}><Text style={[styles.strong, { flexShrink: 1 }]}>{e.name}</Text></ExerciseLink>
          <Text style={styles.strong}>{e.sets} × {Array.isArray(e.reps) ? e.reps.join('–') : e.reps} reps</Text>
        </View>
        {!!details && <Text style={styles.detail}>{details}</Text>}
        {!!e.notes && <Text style={styles.detail}>{e.notes}</Text>}
      </View>
    })}
    {!!notes && <Text style={styles.body}>{notes}</Text>}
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
      <View style={styles.row}>
        <ExerciseLink name={e.name}><Text style={[styles.strong, { flexShrink: 1 }]}>{e.name}</Text></ExerciseLink>
      </View>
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
  const desktop = useDesktop()
  const [confirm, setConfirm] = useState(false)
  const footer = !session || session.status === 'in_progress'
    ? <Action title={session ? 'Resume session' : 'Start session'} icon="play" onPress={start} />
    : session.status === 'skipped' ? <Action title="Undo skip" icon="rotate-ccw" onPress={undo} /> : null
  const options = !session && <View>
    <Row title="Edit or move" icon="edit-2" onPress={edit} />
    {confirm ? <View style={{ gap: 12, marginTop: 15 }}>
      <Text style={styles.body}>Mark this activity as skipped? You can undo it later.</Text>
      <Action title="Confirm skip" tone="dark" onPress={skip} />
      <Action title="Cancel" tone="outline" onPress={() => setConfirm(false)} />
    </View> : <Row title="Skip activity" icon="skip-forward" onPress={() => setConfirm(true)} />}
  </View>
  const hasPlan = (!session || session.plannedActivityId) && !!(
    activity.targetKm || activity.targetMinutes || activity.exercises?.length || activity.notes || activity.date !== date
  )
  const split = desktop && hasPlan
  const result = session && <Result session={session} />
  const plan = hasPlan && <Plan {...entry} />
  return <Page title={nameOf(activity)} onBack={onBack} label={dateText(date)} desktopWidth={split ? 1080 : 740}
    footer={split && !session ? undefined : footer}>
    {split ? <View style={styles.columns}>
      <View style={styles.grow}>{result || plan}</View>
      {session ? <View style={styles.grow}>{plan}</View> : <View style={styles.aside}>{footer}{options}</View>}
    </View> : <>{result}{plan}{options}</>}
  </Page>
}
