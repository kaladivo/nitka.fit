import { Text, View } from 'react-native'
import type { SessionExercise } from '../../../shared/workout'
import { ExerciseGroup } from '../ExerciseGroup'
import { Action, colors, Icon, Row, styles as s, Tap } from '../ui'
import { exerciseGroups, prescription, type Step } from './model'

export function ExerciseList({ list, active, removed, select, options, add, restore }: {
  list: Step[]; active?: Step; removed: SessionExercise[]; select: (step: Step) => void; options: (step: Step) => void
  add: () => void; restore: (slot: string) => void
}) {
  const item = (step: Step, rest = true) => {
    const complete = !step.pending.length
    return <View style={[s.row, { gap: 4 }]}>
      <Tap label={step.name + ', ' + step.done + ' of ' + step.sets + (step.sets === 1 ? ' set' : ' sets')} selected={step === active} onPress={() => select(step)}
        style={{ ...s.spread, ...s.grow, minHeight: 60, paddingVertical: 9 }}>
        <View style={s.grow}>
          <Text style={[s.strong, complete && step !== active && { color: colors.muted }]}>{step.name}</Text>
          <Text style={s.detail}>{prescription(step, rest)}</Text>
        </View>
        {complete && <Icon name="check-circle" size={17} />}
        <Text style={s.label}>{step.done}/{step.sets}</Text>
      </Tap>
      <Tap label={step.name + ' options'} onPress={() => options(step)} style={s.touch}><Icon name="more-horizontal" size={20} /></Tap>
    </View>
  }
  return <>
    <View>{exerciseGroups(list).map(group => group.length === 1
      ? <View key={group[0].slot} style={s.rule}>{item(group[0])}</View>
      : <ExerciseGroup key={group[0].slot} exercises={group} active={active}>{item}</ExerciseGroup>)}</View>
    <Action title="Add exercise" tone="outline" icon="plus" onPress={add} />
    {removed.length > 0 && <View>
      <Text style={s.label}>Removed today</Text>
      {removed.map(exercise => <Row key={exercise.slot} title={exercise.name} detail="Tap to restore" icon="rotate-ccw" onPress={() => restore(exercise.slot)} />)}
    </View>}
  </>
}
