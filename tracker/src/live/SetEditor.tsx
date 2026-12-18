import { useState } from 'react'
import { Modal, ScrollView, Text, View } from 'react-native'
import type { Activity, Session } from '../../../shared/types'
import { ExerciseLink } from '../exercises/Details'
import { setText } from '../record'
import { Action, colors, Icon, styles as s, Tap } from '../ui'
import { editSet, type LiveSession, type SetEntry } from './model'
import { draft, readSet, SetInputs, SetOptions, type Draft } from './SetFields'

export type SetTarget = { exercise: number; index: number; id?: string }

export function LoggedExercises({ session, edit }: { session: Session; edit: (item: SetEntry) => void }) {
  return session.exercises?.map((result, exercise) => (result.sets.length > 0 || result.notes) && <View key={exercise} style={[s.rule, { gap: 4, paddingVertical: 7 }]}>
    <View style={s.row}>
      <ExerciseLink name={result.name} exerciseId={result.exerciseId}><Text style={[s.strong, { flexShrink: 1 }]}>{result.name}</Text></ExerciseLink>
    </View>
    {result.sets.map((set, index) => <Tap key={set.id ?? index} label={'Edit ' + result.name + ', ' + setText(set)}
      style={{ ...s.spread, minHeight: 44 }} onPress={() => edit({ exercise, index, set })}>
      <Text style={[s.body, s.grow]}>{setText(set)}</Text>
      <Icon name="edit-2" size={16} color={colors.muted} />
    </Tap>)}
    {!!result.notes && <Text style={s.detail}>{result.notes}</Text>}
  </View>)
}

export function SetEditor({ activity, session, target, save, back }: {
  activity: Activity; session: LiveSession; target: SetTarget; save: (session: Session) => void; back: () => void
}) {
  const result = session.exercises?.[target.exercise]
  const set = result?.sets[target.index]
  const [value, setValue] = useState(() => set && draft(set))
  const [confirm, setConfirm] = useState(false)
  const change = (patch: Partial<Draft>) => setValue(current => current && { ...current, ...patch })
  const values = value && readSet(value)
  const valid = set && set.id === target.id && result && value
  return <Modal transparent accessibilityLabel="Edit set" onRequestClose={back}>
    <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,.4)', justifyContent: 'center', padding: 14 }}>
      <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0, width: '100%', maxWidth: 440,
        alignSelf: 'center', backgroundColor: colors.bg, borderRadius: 16 }} contentContainerStyle={{ padding: 18, gap: 14 }}>
        <View style={s.spread}>
          <View style={s.grow}>
            <Text style={s.label}>Edit set</Text>
            <Text accessibilityRole="header" style={s.heading}>{valid ? result.name : 'Set changed'}</Text>
          </View>
          <Tap label="Cancel edit" onPress={back} style={s.touch}><Icon name="x" /></Tap>
        </View>
        {valid ? <>
          <View style={s.row}><SetInputs value={value} change={change} /></View>
          <SetOptions value={value} change={change} />
          <Action title="Save set" icon="check" disabled={!values} onPress={() => {
            if (values) save(editSet(activity, session, target, values))
          }} />
          {session.status === 'in_progress' && <Tap label={confirm ? 'Confirm removal' : 'Remove set'} style={s.touch}
            onPress={() => confirm ? save(editSet(activity, session, target)) : setConfirm(true)}>
            <Text style={[s.strong, { color: colors.warning }]}>{confirm ? 'Confirm removal' : 'Remove set'}</Text>
          </Tap>}
        </> : <Text style={s.body}>Open the updated log to edit this set.</Text>}
      </ScrollView>
    </View>
  </Modal>
}
