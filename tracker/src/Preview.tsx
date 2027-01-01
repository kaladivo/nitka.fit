import { useState } from 'react'
import { Text, View } from 'react-native'
import type { Exercise, Session } from '../../shared/types'
import { HealthReceipt } from './AppleHealth'
import { ExerciseLink } from './exercises/Details'
import { ExerciseGroup } from './ExerciseGroup'
import { clock, exerciseGroups, type SetEntry } from './live/model'
import { LoggedExercises } from './live/SetEditor'
import { actual, dateText, meditationProgress, nameOf, statuses, type Entry, ymd } from './record'
import { Action, Mark, Page, Row, styles, useDesktop } from './ui'

function Prescription({ exercise, showRest }: { exercise: Exercise; showRest: boolean }) {
  const { name, sets, reps, durationSeconds, kg, kgPerHand, warmupSets, rir, restSec, notes } = exercise
  const details = [
    kg !== undefined && kg + ' kg',
    kgPerHand !== undefined && kgPerHand + ' kg per hand',
    warmupSets && warmupSets + (warmupSets === 1 ? ' warm-up' : ' warm-ups'),
    showRest && restSec !== undefined && (restSec ? clock(restSec) + ' rest' : 'No rest'),
    rir !== undefined && rir + ' RIR',
  ].filter(Boolean).join(' · ')
  return <View style={{ gap: 3 }}>
    <View style={styles.spread}>
      <ExerciseLink name={name} exerciseId={exercise.exerciseId}><Text style={[styles.strong, { flexShrink: 1 }]}>{name}</Text></ExerciseLink>
      <Text style={styles.strong}>{sets} × {durationSeconds ? clock(durationSeconds) : (Array.isArray(reps) ? reps.join('–') : reps) + (reps === 1 ? ' rep' : ' reps')}</Text>
    </View>
    {!!details && <Text style={styles.detail}>{details}</Text>}
    {!!notes && <Text style={styles.detail}>{notes}</Text>}
  </View>
}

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
    {exerciseGroups(exercises ?? []).map((group, i) => {
      if (group.length === 1) return <View key={i} style={[styles.rule, { paddingBottom: 14 }]}>
        <Prescription exercise={group[0]} showRest />
      </View>
      return <ExerciseGroup key={i} exercises={group}>
        {(exercise, showRest) => <View style={{ paddingBottom: 7 }}>
          <Prescription exercise={exercise} showRest={showRest} />
        </View>}
      </ExerciseGroup>
    })}
    {!!notes && <Text style={styles.body}>{notes}</Text>}
  </View>
}

function Result({ session, edit }: { session: Session; edit: (item: SetEntry) => void }) {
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
    <HealthReceipt session={session} />
    <LoggedExercises session={session} edit={edit} />
    {!!session.notes && <Text style={styles.body}>{session.notes}</Text>}
  </View>
}

export default function Preview({ entry, onBack, start, edit, editSet, skip, undo }: {
  editSet: (item: SetEntry) => void
  entry: Entry; onBack: () => void; start: () => void; edit: () => void; skip: () => void; undo: () => void
}) {
  const { activity, session, date, meditation } = entry
  const desktop = useDesktop()
  const [confirm, setConfirm] = useState(false)
  const more = meditation && date === ymd() && session?.status === 'completed'
  const footer = more
    ? <Action title={meditation.seconds < meditation.target ? 'Continue meditation' : 'Meditate again'} icon="play" onPress={start} />
    : !session || session.status === 'in_progress'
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
  const result = session && <Result session={session} edit={editSet} />
  const plan = hasPlan && <View style={{ gap: 12 }}>
    <Plan {...entry} />
    {meditation && <Text style={styles.strong}>{meditationProgress(meditation)}</Text>}
  </View>
  return <Page title={nameOf(activity)} onBack={onBack} label={dateText(date)} desktopWidth={split ? 1080 : 740}
    footer={split && !session ? undefined : footer}>
    {split ? <View style={styles.columns}>
      <View style={styles.grow}>{result || plan}</View>
      {session ? <View style={styles.grow}>{plan}</View> : <View style={styles.aside}>{footer}{options}</View>}
    </View> : <>{result}{plan}{options}</>}
  </Page>
}
