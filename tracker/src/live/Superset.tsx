import { Text, View } from 'react-native'
import { ExerciseLink } from '../exercises/Details'
import { LinkedExercise } from '../ExerciseGroup'
import { Icon, styles as s, Tap } from '../ui'
import { clock, prescription, roundOf, roundRest, roundsOf, type LiveSession, type Step } from './model'
import { SetTable, type Member, type SetActions } from './SetTable'
import type { CellEntry } from './entry'
import type { Reveal } from './Frame'

export function Superset({ members, active, session, entry, paused, actions, options, select, reveal, notes }: {
  members: Member[]; active: Step; session: LiveSession; entry?: CellEntry; paused: boolean; actions: SetActions
  options: (step: Step) => void; select: (step: Step) => void; reveal: Reveal['reveal']; notes: (step: Step) => React.ReactNode
}) {
  const steps = members.map(member => member.step)
  const rest = roundRest(steps, active)
  return <View style={{ gap: 8 }}>
    <View style={[s.spread, { flexWrap: 'wrap', gap: 4 }]}>
      <Text style={s.label}>Superset {active.superset} · {active.pending.length
        ? (active.pending[0].isWarmup ? 'Warm-up' : 'Round ' + (roundOf(active) + 1) + '/' + Math.max(...steps.map(roundsOf))) : 'Done'}</Text>
      <Tap label={'Change rest after round, ' + (rest ? clock(rest) : 'no rest')} onPress={() => options(active)} style={{ ...s.row, minHeight: 44, gap: 6 }}>
        <Icon name="clock" size={15} /><Text style={[s.strong, { fontSize: 15 }]}>{rest ? clock(rest) + ' after round' : 'No rest'}</Text>
      </Tap>
    </View>
    <View>
      {members.map((member, index) => {
        const { step } = member
        const current = step === active
        return <LinkedExercise key={step.slot} index={index} count={members.length} active={current}>
            <View role="group" accessibilityLabel={step.name} style={{ paddingBottom: 12, gap: 4 }}>
              <View style={s.spread}>
                <Tap label={'Select ' + step.name} selected={current} onPress={() => select(step)} style={{ ...s.grow, minHeight: 44, paddingTop: 4 }}>
                  <Text accessibilityRole="header" style={[s.heading, { fontSize: 25, lineHeight: 27 }]}>{step.name}</Text>
                  <Text style={s.detail}>{prescription(step, false)}</Text>
                </Tap>
                <ExerciseLink name={step.name} exerciseId={step.exerciseId} />
                <Tap label={step.name + ' options'} onPress={() => options(step)} style={s.touch}><Icon name="more-horizontal" /></Tap>
              </View>
              {notes(step)}
              <SetTable member={member} session={session} current={current} entry={entry} paused={paused} actions={actions} reveal={reveal} grouped />
            </View>
          </LinkedExercise>
      })}
    </View>
  </View>
}
