import { useState } from 'react'
import { Platform, Text, View } from 'react-native'
import type { Activity, LoggedSet, Session } from '../../../shared/types'
import { ExerciseLink } from '../exercises/Details'
import { setText } from '../record'
import { Action, colors, Icon, Row, Sheet, styles as s, Tap } from '../ui'
import { Cell } from './Cell'
import { Effort } from './Effort'
import { fieldPatch, fieldsOf, fieldText, validField, type Entry, type Field } from './entry'
import { Keypad } from './Keypad'
import { addDrop, barFor, canDrop, editSet, steps, type LiveSession, type SetEntry } from './model'
import { kindFlags, KindPicker, kindOf } from './Sheets'

export type SetTarget = { exercise: number; index: number; id?: string }

export function LoggedExercises({ session, edit, except }: { session: Session; edit: (item: SetEntry) => void; except?: Set<number> }) {
  return session.exercises?.map((result, exercise) => !except?.has(exercise) && (result.sets.length > 0 || result.notes) && <View key={exercise} style={[s.rule, { gap: 4, paddingVertical: 7 }]}>
    <View style={s.row}>
      <ExerciseLink name={result.name} exerciseId={result.exerciseId}><Text style={[s.strong, { flexShrink: 1 }]}>{result.name}</Text></ExerciseLink>
      {!!result.superset && <Text style={s.label}>Superset {result.superset}</Text>}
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
  const [value, setValue] = useState(set)
  const [entry, setEntry] = useState<Entry>()
  const [confirm, setConfirm] = useState(false)
  const [hand, setHand] = useState(set?.kgPerHand != null)
  const [bar, setBar] = useState(() => result && barFor(result))
  if (!set || set.id !== target.id || !value) return <Sheet label="Edit set" title="Set changed" close={back}>
    <Text style={s.body}>Open the updated log to edit this set.</Text>
  </Sheet>
  const step = steps(activity, session).find(item => item.logged.some(other => other.set === set))
  const valid = !entry || validField(entry.field, entry.text)

  function type(next: Entry) {
    setEntry(next)
    setHand(next.hand)
    const patch = fieldPatch(next)
    if (patch) setValue({ ...value!, ...patch } as LoggedSet)
  }
  const focus = (field: Field) => setEntry({ field, text: fieldText(value, field), hand, fresh: true })
  const submit = () => save(editSet(activity, session, target, value))
  function dropAfter() {
    const next = editSet(activity, session, target, value)
    save(addDrop(next, steps(activity, next).find(item => item.slot === step!.slot)!))
  }
  return <Sheet label="Edit set" title={result!.name} close={back} footer={entry && Platform.OS !== 'web'
    ? <Keypad entry={entry} change={type} bar={bar} setBar={setBar} done={() => setEntry(undefined)}
        next={entry.field === 'load' ? () => focus(fieldsOf(value).at(-1)!) : undefined} />
    : <Action title="Save set" icon="check" disabled={!valid} onPress={submit} />}>
    <View style={[s.row, { alignItems: 'flex-end' }]}>{fieldsOf(value).map(field => <View key={field} style={[s.grow, { gap: 5 }]}>
      <Text style={s.label}>{field === 'load' ? hand ? 'kg/hand' : 'kg' : field === 'time' ? 'Time' : 'Reps'}</Text>
      <Cell row="Logged set" field={field} active text={entry?.field === field ? entry.text : fieldText(value, field)} focused={entry?.field === field}
        fresh={entry?.fresh} focus={() => focus(field)} blur={() => setEntry(undefined)}
        change={text => entry && type({ ...entry, text, fresh: false })} />
    </View>)}</View>
    {Platform.OS === 'web' && <Tap label="Per hand" selected={hand} style={{ ...s.row, minHeight: 44, gap: 7 }}
      onPress={() => {
        setHand(!hand)
        setValue({ ...value, ...fieldPatch({ field: 'load', text: fieldText(value, 'load'), hand: !hand, fresh: true }) } as LoggedSet)
      }}>
      <Icon name={hand ? 'check-square' : 'square'} size={18} /><Text style={s.body}>Per hand</Text>
    </Tap>}
    {!entry || Platform.OS === 'web' ? <>
      {!value.isWarmup && !value.durationSeconds && <View style={{ gap: 6 }}>
        <Text style={s.label}>Reps left</Text>
        <Effort value={value.rir} change={rir => setValue({ ...value, rir })} />
      </View>}
      <KindPicker drop={!value.durationSeconds} value={kindOf(value)} change={kind => setValue({ ...value, ...kindFlags(kind) })} />
      {session.status === 'in_progress' && <View>
        {step?.name === result!.name && !value.isWarmup && canDrop(step) && <Row title="Add drop set" icon="corner-down-right" onPress={dropAfter} />}
        <Row title={confirm ? 'Confirm removal' : 'Remove set'} icon="trash-2"
          onPress={() => confirm ? save(editSet(activity, session, target)) : setConfirm(true)} />
      </View>}
    </> : null}
  </Sheet>
}
