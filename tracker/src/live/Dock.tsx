import { useEffect, useRef, useState } from 'react'
import { Platform, Text, Vibration, View } from 'react-native'
import type { LoggedSet } from '../../../shared/types'
import { Action, colors, Icon, styles as s, Tap } from '../ui'
import { Effort } from './Effort'
import { Progress } from './Frame'
import { clock } from './model'

const big = [s.heading, { fontSize: 40, lineHeight: 46, fontVariant: ['tabular-nums' as const] }]

// iPhones get a sound and a haptic from the workout module, which also works in the background.
function useBuzz(reached: boolean) {
  const before = useRef(reached)
  useEffect(() => {
    if (Platform.OS !== 'ios' && reached && !before.current) Vibration.vibrate([0, 250, 120, 250])
    before.current = reached
  }, [reached])
}

// After the countdown the clock keeps going, so you can see how long you really rested.
export function Rest({ elapsed, start, end, change }: { elapsed: number; start: number; end: number; change: (end: number) => void }) {
  const left = end - elapsed
  const over = left <= 0
  useBuzz(over)
  const button = (label: string, title: string, next: number) => <Tap label={label} style={{ ...s.touch, paddingHorizontal: 7 }}
    onPress={() => change(next)}><Text style={s.strong}>{title}</Text></Tap>
  return <View style={{ gap: 2 }}>
    <Progress ratio={over ? 1 : left / (end - start)} />
    <View style={s.spread}>
      <View style={[s.row, { gap: 9 }]}>
        <Text style={s.label}>{over ? 'Over' : 'Rest'}</Text>
        <Text accessibilityLabel={over ? 'Rest over by ' + clock(-left) : 'Rest remaining ' + clock(left)}
          style={[big, over && { color: colors.warning }]}>{over ? '+' + clock(-left) : clock(left)}</Text>
      </View>
      <View style={[s.row, { gap: 2 }]}>
        {!over && button('Subtract 15 seconds', '−15', Math.max(elapsed, end - 15))}
        {button('Add 15 seconds', '+15', Math.max(end, elapsed) + 15)}
        {button(over ? 'Clear rest' : 'Skip rest', over ? 'Clear' : 'Skip', 0)}
      </View>
    </View>
  </View>
}

// Keeps the rest in sight while the keypad covers the dock.
export function RestLine({ elapsed, end }: { elapsed: number; end: number }) {
  const left = end - elapsed
  useBuzz(left <= 0)
  return <Text accessibilityLabel={left <= 0 ? 'Rest over by ' + clock(-left) : 'Rest remaining ' + clock(left)}
    style={[s.label, { textAlign: 'center', fontVariant: ['tabular-nums'] }, left <= 0 && { color: colors.warning }]}>
    {left <= 0 ? 'Rest over +' + clock(-left) : 'Rest ' + clock(left)}
  </Text>
}

export function LastEffort({ name, set, change, open, undo }: {
  name: string; set: LoggedSet; change: (rir?: number) => void; open: () => void; undo?: () => void
}) {
  const [editing, setEditing] = useState(false)
  const rated = set.rir != null && !editing
  return <View>
    <View style={s.row}>
      <Tap label={rated ? `Change effort, ${name}, ${set.rir} ${set.rir === 1 ? 'rep' : 'reps'} left` : 'Show ' + name}
        onPress={rated ? () => setEditing(true) : open} style={{ ...s.spread, ...s.grow, minHeight: 44 }}>
        <Text numberOfLines={1} style={[s.strong, { fontSize: 15, flexShrink: 1 }]}>{name}</Text>
        <Text style={s.detail}>{rated ? set.rir + ' left' : 'Reps left?'}</Text>
      </Tap>
      {undo && <Tap label={'Undo ' + name} onPress={undo} style={{ ...s.touch, marginRight: -12 }}><Icon name="corner-up-left" size={18} /></Tap>}
    </View>
    {!rated && <Effort value={set.rir} change={rir => { setEditing(false); change(rir) }} />}
  </View>
}

export function Hold({ held, target, name, cancel, stop }: { held: number; target?: number; name: string; cancel: () => void; stop: () => void }) {
  const ready = held < 0
  const reached = !!target && held >= target
  useBuzz(reached)
  return <View style={{ gap: 8 }}>
    {!!target && <Progress ratio={Math.max(0, held) / target} />}
    <View style={s.spread}>
      <View style={s.grow}>
        <Text numberOfLines={1} style={s.label}>{ready ? 'Get ready' : reached ? 'Target reached' : target ? 'Hold · target ' + clock(target) : 'Hold'}</Text>
        <Text numberOfLines={1} style={s.strong}>{name}</Text>
      </View>
      <Text accessibilityLabel={ready ? 'Starts in ' + -held + (-held === 1 ? ' second' : ' seconds') : 'Held ' + clock(held)}
        style={[s.title, { fontSize: 72, lineHeight: 76, fontVariant: ['tabular-nums'] }]}>{ready ? -held : clock(held)}</Text>
    </View>
    <View style={[s.row, { gap: 8 }]}>
      <Tap label="Cancel hold" onPress={cancel} style={{ minHeight: 57, width: 57, borderRadius: 13, borderWidth: 1, borderColor: colors.line,
        alignItems: 'center', justifyContent: 'center' }}><Icon name="x" /></Tap>
      <View style={s.grow}><Action title={ready ? 'Starting…' : 'Stop and log ' + clock(held)} icon="square" disabled={held < 1} onPress={stop} /></View>
    </View>
  </View>
}
