import { useEffect, useState } from 'react'
import { Text, View } from 'react-native'
import { feedback } from '../platform'
import { colors, Icon, Row, Segments, Sheet, styles as s, Tap, type IconName } from '../ui'
import type { FeedbackSettings } from './feedback'
import { clock, exerciseGroups, exerciseNote, roundRest, type LiveSession, type Step } from './model'

export type Kind = 'work' | 'warmup' | 'drop'
const kinds = [['work', 'Working'], ['warmup', 'Warm-up'], ['drop', 'Drop set']] as const
export const kindOf = (set: { isWarmup?: boolean; isDrop?: boolean }): Kind => set.isWarmup ? 'warmup' : set.isDrop ? 'drop' : 'work'
export const kindFlags = (kind: Kind) => ({ isWarmup: kind === 'warmup' || undefined, isDrop: kind === 'drop' || undefined })

export function KindPicker({ value, change, drop }: { value: Kind; change: (kind: Kind) => void; drop: boolean }) {
  return <View style={{ gap: 8 }}>
    <Segments options={kinds.filter(([kind]) => kind !== 'drop' || drop || value === 'drop')} value={value} change={change} />
    {value !== 'work' && <Text style={s.detail}>{value === 'drop' ? "Lighter, straight after the previous set. Doesn't count toward planned sets or bests."
      : "Doesn't count toward planned sets or bests."}</Text>}
  </View>
}

export function PendingSheet({ step, index, change, remove, close }: {
  step: Step; index: number; change: (kind: Kind) => void; remove: () => void; close: () => void
}) {
  return <Sheet label={step.name} title="Set type" close={close}>
    <KindPicker drop={!step.durationSeconds && index + step.logged.length > 0} value={kindOf(step.pending[index])} change={change} />
    <Row title="Remove set" icon="trash-2" onPress={remove} />
  </Sheet>
}

function IconButton({ label, icon, onPress }: { label: string; icon: IconName; onPress?: () => void }) {
  return <Tap label={label} disabled={!onPress} onPress={() => onPress?.()}
    style={{ ...s.touch, width: 48, borderWidth: 1, borderColor: colors.line, borderRadius: 10 }}><Icon name={icon} size={18} /></Tap>
}

export function Stepper({ value, less, more, label }: { value: string; less?: () => void; more: () => void; label: string }) {
  return <View style={[s.row, { gap: 8 }]}>
    <IconButton label={'Less ' + label} icon="minus" onPress={less} />
    <Text style={[s.heading, { fontSize: 26, minWidth: 66, textAlign: 'center', fontVariant: ['tabular-nums'] }]}>{value}</Text>
    <IconButton label={'More ' + label} icon="plus" onPress={more} />
  </View>
}

export interface ExerciseActions {
  rest: (step: Step, seconds: number) => void
  time: (step: Step, timed: boolean) => void
  hands: (step: Step, perHand: boolean) => void
  swap: (step: Step) => void
  pair: (step: Step) => void
  unlink: (step: Step) => void
  move: (step: Step, by: -1 | 1) => void
  note: (step: Step) => void
  link: (step: Step, partner: Step) => void
  remove: (step: Step) => void
}

// Rest alerts start off, so offer them where you set the rest.
function RestAlerts() {
  const [settings, setSettings] = useState<FeedbackSettings>()
  useEffect(() => { feedback?.feedbackSettings().then(setSettings).catch(() => {}) }, [])
  if (!feedback || !settings || settings.alerts || settings.denied) return null
  return <Row title="Alert me when rest ends" detail="Also when your iPhone is locked" icon="bell"
    onPress={() => { feedback!.setFeedback('alerts', true).then(setSettings).catch(() => {}) }} />
}

const restPresets = [0, 60, 90, 120, 180].map(seconds => [String(seconds), seconds ? clock(seconds) : 'None'] as const)

export function ExerciseSheet({ step, hand, list, session, actions, close }: {
  step: Step; hand: boolean; list: Step[]; session: LiveSession; actions: ExerciseActions; close: () => void
}) {
  const groups = exerciseGroups(list)
  const position = groups.findIndex(group => group.includes(step))
  const grouped = groups[position]?.length > 1
  const rest = roundRest(list, step)
  const saved = exerciseNote(session, step)
  const partner = !grouped && [...list.slice(list.indexOf(step) + 1), ...list.slice(0, list.indexOf(step))].find(item => item.pending.length)
  const then = (action: () => void) => () => { close(); action() }
  return <Sheet label={step.done + ' of ' + step.sets + (step.sets === 1 ? ' set' : ' sets')} title={step.name} close={close}>
    <View style={{ gap: 8 }}>
      <View style={s.spread}>
        <View style={s.grow}>
          <Text style={s.strong}>{grouped ? 'Rest after round' : 'Rest'}</Text>
          <Text style={s.detail}>For this workout</Text>
        </View>
        <Stepper label="rest" value={rest ? clock(rest) : 'None'} less={rest ? () => actions.rest(step, Math.max(0, rest - 15)) : undefined}
          more={() => actions.rest(step, rest + 15)} />
      </View>
      <Segments options={restPresets} value={String(rest)} change={value => actions.rest(step, Number(value))} />
      <RestAlerts />
    </View>
    <View style={{ gap: 8 }}>
      <Text style={s.strong}>Track</Text>
      <Segments options={[['reps', 'Reps'], ['time', 'Time']]} value={step.durationSeconds ? 'time' : 'reps'}
        change={value => actions.time(step, value === 'time')} />
      <Segments options={[['total', 'Total weight'], ['hand', 'Per hand']]} value={hand ? 'hand' : 'total'}
        change={value => actions.hands(step, value === 'hand')} />
    </View>
    <View>
      {partner && <Row title={'Superset with ' + list.filter(item => item === partner || partner.superset && item.superset === partner.superset).map(item => item.name).join(' and ')} icon="link" onPress={then(() => actions.link(step, partner))} />}
      <Row title={grouped ? 'Add to superset' : 'Choose superset exercises'} icon={partner ? 'list' : 'link'} onPress={then(() => actions.pair(step))} />
      {grouped && <Row title="Remove from superset" icon="scissors" onPress={then(() => actions.unlink(step))} />}
      <Row title="Swap exercise" icon="repeat" onPress={then(() => actions.swap(step))} />
      <Row title={saved ? 'Edit note' : 'Add note'} detail={saved} icon="edit-3" onPress={then(() => actions.note(step))} />
      <View style={[s.spread, s.rule, { minHeight: 62 }]}>
        <Text style={s.strong}>Position {position + 1} of {groups.length}</Text>
        <View style={[s.row, { gap: 8 }]}>
          <IconButton label="Move earlier" icon="arrow-up" onPress={position ? () => actions.move(step, -1) : undefined} />
          <IconButton label="Move later" icon="arrow-down" onPress={position < groups.length - 1 ? () => actions.move(step, 1) : undefined} />
        </View>
      </View>
      <Row title={step.logged.length ? 'Skip remaining sets' : 'Remove from workout'} icon="trash-2"
        disabled={!!step.logged.length && !step.pending.length} onPress={then(() => actions.remove(step))} />
    </View>
  </Sheet>
}
