import { useState } from 'react'
import { Text, View } from 'react-native'
import { ExerciseLink } from '../exercises/Details'
import { LinkedExercise } from '../ExerciseGroup'
import { Icon, styles as s, Tap } from '../ui'
import { clock, prescription, roundRest, type LiveSession, type SetEntry, type Step } from './model'
import { SetTable, type SetRows } from './SetFields'

interface Props {
  rows: SetRows[]
  active: Step
  session: LiveSession
  edit: (entry: SetEntry) => void
  select: (step: Step) => void
  swap: (step: Step) => void
  log: (row: SetRows) => void
}

export function Superset({ rows, active, session, edit, select, swap, log }: Props) {
  const members = rows.map(row => row.step)
  const total = Math.max(...members.map(step => step.sets))
  const rest = roundRest(members, active)
  const previous = rows.some(row => row.previous.length > 0)
  return <View style={{ gap: 8 }}>
    <View style={[s.spread, { flexWrap: 'wrap', gap: 4 }]}>
      <Text style={s.label}>Superset {active.superset} · {active.done >= active.sets ? 'Extra set' : 'Round ' + (active.done + 1) + '/' + total}</Text>
      <Text style={s.detail}>{rest ? clock(rest) + ' rest after round' : 'No rest'}</Text>
    </View>
    <View>
      {rows.map((row, index) => {
        const { step } = row
        const current = step === active
        return <LinkedExercise key={step.slot} index={index} count={rows.length} active={current}>
          <View role="group" accessibilityLabel={step.name} style={{ paddingBottom: 14, gap: 4 }}>
            <View style={s.spread}>
              <Tap label={'Select ' + step.name} selected={current} onPress={() => select(step)} style={{ ...s.grow, minHeight: 44, paddingTop: 4 }}>
                <Text accessibilityRole="header" style={[s.heading, { fontSize: 25, lineHeight: 27 }]}>{step.name}</Text>
                <Text style={s.detail}>{prescription(step, false)}</Text>
              </Tap>
              <ExerciseLink name={step.name} exerciseId={step.exerciseId} />
              <Tap label={'Swap ' + step.name} onPress={() => swap(step)} style={{ ...s.touch, ...s.row, gap: 5 }}>
                <Icon name="repeat" size={16} /><Text style={[s.strong, { fontSize: 14 }]}>Swap</Text>
              </Tap>
            </View>
            {step.name !== step.planned && <Text style={s.detail}>In place of {step.planned}</Text>}
            {!!step.notes && <MovementNote notes={step.notes} />}
            <SetTable {...row} session={session} edit={edit} group={{ current, previous, log: () => log(row), select: () => select(step) }} />
          </View>
        </LinkedExercise>
      })}
    </View>
  </View>
}

function MovementNote({ notes }: { notes: string }) {
  const [open, setOpen] = useState(false)
  if (notes.length <= 45) return <Text style={s.detail}>{notes}</Text>
  return <Tap label={notes} expanded={open} onPress={() => setOpen(!open)} style={{ ...s.spread, minHeight: 44 }}>
    <Text numberOfLines={open ? undefined : 1} style={[s.detail, { flexShrink: 1 }]}>{notes}</Text>
    <Icon name={open ? 'chevron-up' : 'chevron-down'} size={16} />
  </Tap>
}
