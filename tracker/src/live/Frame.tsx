import type { ReactNode } from 'react'
import { ScrollView, Text, View } from 'react-native'
import type { Activity, FitnessRecord, Session } from '../../../shared/types'
import { Action, colors, Icon, styles as s, Tap } from '../ui'
import { clock, running, toggleTimer, type LiveSession } from './model'

export interface Controls {
  activity: Activity
  session: LiveSession
  record: FitnessRecord
  save: (session: Session) => void
  onClose: () => void
  elapsed: number
  finish: () => void
}

export function Frame({ controls, children, action }: { controls: Controls; children: ReactNode; action?: ReactNode }) {
  const { session, onClose, save, elapsed, finish } = controls
  const active = running(session)
  const toggle = () => save(toggleTimer(session))
  return <View style={{ flex: 1, paddingHorizontal: 22, paddingVertical: 20 }}>
    <View style={[s.spread, s.rule, { paddingBottom: 10 }]}>
      <View style={s.row}>
        <Tap label="Minimize session" onPress={onClose} style={{ ...s.touch, marginLeft: -9 }}>
          <Icon name="chevron-down" size={25} />
        </Tap>
        <View style={[s.row, { gap: 7 }]}>
          <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: active ? colors.accent : colors.muted }} />
          <Text style={[s.label, { color: colors.ink }]}>{active ? 'Live' : 'Paused'}{action ? '  ' + clock(elapsed) : ''}</Text>
        </View>
      </View>
      <View style={s.row}>
        {action && active && <Tap label="Pause" onPress={toggle} style={s.touch}><Icon name="pause" size={19} /></Tap>}
        <Tap label="Finish" onPress={finish} style={s.touch}><Text style={s.strong}>Finish</Text></Tap>
      </View>
    </View>
    <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
      contentContainerStyle={{ flexGrow: 1, paddingVertical: 22, gap: 20 }}>
      {children}
    </ScrollView>
    <View style={{ paddingTop: 10 }}>
      {active && action ? action : <Action title={active ? 'Pause' : 'Resume'} icon={active ? 'pause' : 'play'} onPress={toggle} />}
    </View>
  </View>
}

export function Scale({ ratio, left, right }: { ratio: number; left: string; right: string }) {
  const index = Math.floor(Math.min(1, ratio) * 50)
  return <View style={{ gap: 8 }} accessibilityRole="progressbar"
    accessibilityValue={{ min: 0, max: 100, now: Math.min(100, Math.round(ratio * 100)) }}>
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', height: 28 }}>
      {Array.from({ length: 51 }, (_, i) => <View key={i} style={{
        width: index === i ? 3 : 2, height: i === index ? 28 : i % 5 ? 10 : 20,
        backgroundColor: i <= index ? colors.accent : i % 5 ? colors.line : colors.muted,
      }} />)}
    </View>
    <View style={s.spread}>
      <Text style={s.label}>{left}</Text>
      <Text style={[s.label, { color: colors.ink }]}>{right}</Text>
    </View>
  </View>
}
