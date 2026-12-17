import type { ReactNode } from 'react'
import { ScrollView, Text, useWindowDimensions, View } from 'react-native'
import type { Activity, FitnessRecord, Session } from '../../../shared/types'
import { Action, colors, Icon, styles as s, Tap, useDesktop } from '../ui'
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

export function Frame({ controls, children, action, sidebar, timer = false }: {
  controls: Controls; children: ReactNode; action?: ReactNode; sidebar?: ReactNode; timer?: boolean
}) {
  const { session, onClose, save, elapsed, finish } = controls
  const desktop = useDesktop()
  const active = running(session)
  const compact = useWindowDimensions().height <= 700 && (desktop ? !timer : !!action)
  const toggle = () => save(toggleTimer(session))
  const button = active && action ? action : <Action title={active ? 'Pause' : 'Resume'} icon={active ? 'pause' : 'play'} onPress={toggle} />
  return <View style={[{ flex: 1, paddingHorizontal: 22, paddingVertical: compact ? 12 : 20 },
    desktop && { width: '100%', maxWidth: 1160, alignSelf: 'center', paddingHorizontal: 40 }]}>
    <View style={[s.spread, s.rule, { paddingBottom: 10 }]}>
      <View style={s.row}>
        <Tap label="Minimize session" onPress={onClose} style={{ ...s.touch, marginLeft: -9 }}>
          <Icon name={desktop ? 'arrow-left' : 'chevron-down'} size={25} />
        </Tap>
        <View style={[s.row, { gap: 7 }]}>
          <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: active ? colors.accent : colors.muted }} />
          <Text style={[s.label, { color: colors.ink }]}>{active ? 'Live' : 'Paused'}{action ? '  ' + clock(elapsed) : ''}</Text>
        </View>
      </View>
      <View style={s.row}>
        {action && active && <Tap label="Pause" onPress={toggle} style={{ ...s.row, ...s.touch, gap: 6 }}>
          <Icon name="pause" size={19} />
          {desktop && <Text style={s.strong}>Pause</Text>}
        </Tap>}
        <Tap label="Finish" onPress={finish} style={s.touch}><Text style={s.strong}>Finish</Text></Tap>
      </View>
    </View>
    <View style={[s.grow, desktop && { flexDirection: 'row', gap: 42, marginTop: compact ? 18 : 32 }]}>
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={desktop} style={s.grow}
        contentContainerStyle={[{ flexGrow: 1, paddingVertical: compact ? 12 : 22, gap: compact ? 14 : 20 },
          desktop && { paddingVertical: 6, paddingHorizontal: 4, justifyContent: timer ? 'center' : 'flex-start', gap: compact ? 18 : 28 },
          desktop && !sidebar && { width: '100%', maxWidth: 740, alignSelf: 'center' }]}>
        {children}
        {desktop && <View style={(!sidebar || timer) && { width: 280, alignSelf: timer && !sidebar ? 'center' : 'flex-start' }}>{button}</View>}
      </ScrollView>
      {desktop && sidebar && <ScrollView keyboardShouldPersistTaps="handled"
        style={{ flexGrow: 0, width: '40%', borderLeftWidth: 1, borderLeftColor: colors.line }}
        contentContainerStyle={{ flexGrow: 1, gap: 22, paddingLeft: 38, paddingRight: 8, paddingVertical: 6 }}>
        {sidebar}
      </ScrollView>}
    </View>
    {!desktop && <View style={{ paddingTop: 10 }}>{button}</View>}
  </View>
}

export function Progress({ ratio }: { ratio: number }) {
  return <View style={{ height: 3, backgroundColor: colors.line }}>
    <View style={{ height: 3, width: `${Math.min(1, ratio) * 100}%`, backgroundColor: colors.accent }} />
  </View>
}

export function Scale({ ratio, left, right, compact = false }: { ratio: number; left: string; right: string; compact?: boolean }) {
  const index = Math.floor(Math.min(1, ratio) * 50)
  const scale = compact ? 0.5 : 1
  return <View style={{ gap: compact ? 5 : 8 }} accessibilityRole="progressbar" accessibilityLabel={left + ', ' + right}
    accessibilityValue={{ min: 0, max: 100, now: Math.min(100, Math.round(ratio * 100)) }}>
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', height: 28 * scale }}>
      {Array.from({ length: 51 }, (_, i) => <View key={i} style={{
        width: index === i ? 3 : 2, height: (i === index ? 28 : i % 5 ? 10 : 20) * scale,
        backgroundColor: i <= index ? colors.accent : i % 5 ? colors.line : colors.muted,
      }} />)}
    </View>
    <View style={s.spread}>
      <Text style={[s.label, { flexShrink: 1 }]}>{left}</Text>
      <Text style={[s.label, { color: colors.ink }]}>{right}</Text>
    </View>
  </View>
}
