import { useEffectEvent, useLayoutEffect, useState } from 'react'
import { Platform, Text, useWindowDimensions, View } from 'react-native'
import { nameOf } from '../record'
import { Action, colors, fonts, Icon, Mark, styles as s, Tap, useDesktop } from '../ui'
import { Frame, Progress, Scale, type Controls } from './Frame'
import { clock, running, update } from './model'
import { watchDistance } from './gps'
import { keepScreenAwake } from './wakeLock'

type GpsSwitch = [boolean, (enabled: boolean) => void]

function Reading({ label, value, unit }: { label: string; value: string; unit?: string }) {
  const desktop = useDesktop()
  return <View style={desktop ? [s.spread, s.rule, { paddingVertical: 13 }] : [s.grow, { gap: 3 }]}>
    <Text style={s.label}>{label}</Text>
    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
      <Text style={{ fontFamily: fonts.display, fontVariant: ['tabular-nums'], fontWeight: '600',
        fontSize: desktop ? 46 : value.length > 5 ? 26 : 34, color: colors.ink }}>{value}</Text>
      {!!unit && <Text style={s.detail}>{unit}</Text>}
    </View>
  </View>
}

export default function Timer({ controls, distance, quiet, gps, edit }: {
  controls: Controls; distance: boolean; quiet: boolean; gps: GpsSwitch; edit: () => void
}) {
  const { activity, session, elapsed, meditated = 0 } = controls
  const desktop = useDesktop()
  const viewport = useWindowDimensions().width
  const centered = desktop && !distance
  const width = desktop ? centered ? 720 : (Math.min(viewport, 1160) - 80) * 0.6 - 50 : Math.min(viewport, 580) - 44
  const target = Math.round((activity.targetMinutes ?? 0) * 60)
  const total = elapsed + meditated
  const remaining = target - total
  const km = session.distanceKm ?? 0
  const countdown = !distance && target > 0
  const reached = countdown && remaining <= 0
  const meditating = quiet && running(session)
  useLayoutEffect(() => {
    if (meditating && Platform.OS === 'web') return keepScreenAwake(navigator.wakeLock, document)
  }, [meditating])

  const value = distance ? km.toFixed(2) : clock(quiet && reached ? total : countdown ? Math.max(0, remaining) : elapsed)
  const size = Math.floor(Math.min(desktop ? 208 : 148, width * 0.39, (width - (distance ? 66 : 0)) / (value.length * 0.49)))
  const pace = elapsed && km ? clock(Math.round(elapsed / km)) : '–:––'
  const ratio = activity.targetKm ? km / activity.targetKm : target ? total / target : 0
  const goal = activity.targetKm ? activity.targetKm + ' km' : activity.targetMinutes + ' min'
  const finish = quiet ? <Action title="Stop meditation" icon="square" onPress={controls.finish} /> : undefined
  const readings = distance && <View style={!desktop && [s.row, s.rule, { paddingBottom: 20 }]}>
    <Reading label="Time" value={clock(elapsed)} />
    <Reading label="Pace" value={pace} unit="/km" />
    <Reading label="Avg HR" value={String(session.avgHr ?? '–')} unit="bpm" />
  </View>
  const actions = distance && <View style={{ gap: 10 }}>
    <Tap label="Edit readings" style={{ ...s.spread, ...s.rule, minHeight: 52 }} onPress={edit}>
      <View style={s.row}><Icon name="edit-3" size={18} /><Text style={s.strong}>Edit readings</Text></View>
      {session.rpe != null && <Text style={s.detail}>Effort {session.rpe}/10</Text>}
      <Icon name="chevron-right" size={18} />
    </Tap>
    {Platform.OS === 'web' && <Gps controls={controls} gps={gps} />}
  </View>
  const sidebar = distance && <View style={{ flexGrow: 1, justifyContent: 'center', gap: 24 }}>
    {readings}
    {actions}
  </View>
  return <Frame timer controls={controls} action={finish} sidebar={sidebar}>
    <View style={s.spread}>
      <Text accessibilityRole="header" style={[s.grow, s.title, desktop && s.desktopTitle,
        centered && { textAlign: 'center' }]}>{nameOf(activity)}</Text>
      {!quiet && !centered && <Mark size={68} />}
    </View>
    <View style={{ flexGrow: desktop ? 0 : 1, justifyContent: 'center', gap: 24 }}>
      <View style={centered && { alignItems: 'center' }}>
        <Text style={s.label}>{distance ? 'Distance' : quiet && reached ? 'Total meditated' : countdown ? 'Time remaining' : 'Elapsed time'}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 9 }}>
          <Text style={[s.title, { fontSize: size, lineHeight: size * 1.05, fontVariant: ['tabular-nums'], letterSpacing: -size * 0.025 }]}>
            {value}
          </Text>
          {distance && <Text style={[s.strong, { fontSize: 26, lineHeight: 32 }]}>km</Text>}
        </View>
      </View>
      {!!(activity.targetKm || target) && (quiet
        ? <View style={{ gap: 12 }}>
            <Progress ratio={ratio} />
            <Text style={[s.label, centered && { textAlign: 'center' }]}>{remaining > 0 ? clock(total) + ' of ' + goal : goal + ' goal reached'}</Text>
          </View>
        : <Scale ratio={ratio} left={reached ? clock(elapsed) + ' elapsed' : Math.floor(ratio * 100) + '%'} right={goal + (ratio >= 1 ? ' reached' : ' goal')} />)}
      {!desktop && readings}
      {!!activity.notes && <Text style={[s.body, centered && { textAlign: 'center' }]}>{activity.notes}</Text>}
    </View>
    {!desktop && actions}
  </Frame>
}

function Gps({ controls, gps }: { controls: Controls; gps: GpsSwitch }) {
  const active = running(controls.session)
  const [enabled, setEnabled] = gps
  const [hint, setHint] = useState('')
  const addMetres = useEffectEvent((metres: number) => {
    const { session, save } = controls
    save(update(session, { distanceKm: Math.round((session.distanceKm ?? 0) * 1000 + metres) / 1000 }))
  })

  useLayoutEffect(() => {
    if (active && enabled) return watchDistance(navigator.geolocation, document, addMetres, setHint, () => setEnabled(false))
  }, [enabled, active, setEnabled])

  return <View style={s.row}>
    <Tap label={enabled ? 'Stop GPS' : 'Use GPS'} selected={enabled} onPress={() => {
      setEnabled(!enabled)
      setHint('')
    }} style={{ ...s.row, gap: 8, minHeight: 48 }}>
      <Icon name="navigation" size={18} color={enabled ? colors.accent : colors.ink} />
      <Text style={s.strong}>{enabled ? 'Stop GPS' : 'Use GPS'}</Text>
    </Tap>
    <Text style={[s.detail, s.grow]}>{enabled && !active ? 'GPS paused' : hint || 'Keep this screen open. Only distance is saved.'}</Text>
  </View>
}
