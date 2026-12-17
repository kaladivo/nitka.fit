import { useEffect, useRef, useState } from 'react'
import { Platform, Text, useWindowDimensions, View } from 'react-native'
import { nameOf } from '../record'
import { Action, colors, fonts, Icon, Mark, styles as s, Tap } from '../ui'
import { Frame, Scale, type Controls } from './Frame'
import { clock, running, update } from './model'

function Reading({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return <View style={[s.grow, { gap: 3 }]}>
    <Text style={s.label}>{label}</Text>
    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
      <Text style={{ fontFamily: fonts.display, fontVariant: ['tabular-nums'], fontWeight: '600',
        fontSize: value.length > 5 ? 26 : 34, color: colors.ink }}>{value}</Text>
      {!!unit && <Text style={s.detail}>{unit}</Text>}
    </View>
  </View>
}

export default function Timer({ controls, distance, quiet, edit }: {
  controls: Controls; distance: boolean; quiet: boolean; edit: () => void
}) {
  const { activity, session, elapsed } = controls
  const width = Math.min(useWindowDimensions().width, 580) - 44
  const target = Math.round((activity.targetMinutes ?? 0) * 60)
  const remaining = target - elapsed
  const km = session.distanceKm ?? 0
  const countdown = !distance && target > 0
  const reached = countdown && remaining <= 0
  const value = distance ? km.toFixed(2) : clock(countdown ? Math.max(0, remaining) : elapsed)
  const size = Math.floor(Math.min(148, width * 0.39, (width - (distance ? 66 : 0)) / (value.length * 0.49)))
  const pace = elapsed && km ? clock(Math.round(elapsed / km)) : '–:––'
  const ratio = activity.targetKm ? km / activity.targetKm : target ? elapsed / target : 0
  const goal = activity.targetKm ? activity.targetKm + ' km' : activity.targetMinutes + ' min'
  const finish = quiet && reached ? <Action title="Finish session" icon="check" onPress={controls.finish} /> : undefined
  return <Frame controls={controls} action={finish}>
    <View style={s.spread}>
      <Text accessibilityRole="header" style={[s.grow, s.title]}>{nameOf(activity)}</Text>
      {!quiet && <Mark size={68} />}
    </View>
    <View style={{ flexGrow: 1, justifyContent: 'center', gap: 24 }}>
      <View>
        <Text style={s.label}>{distance ? 'Distance' : countdown ? 'Time remaining' : 'Elapsed time'}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 9 }}>
          <Text style={[s.title, { fontSize: size, lineHeight: size * 1.05, fontVariant: ['tabular-nums'], letterSpacing: -size * 0.025 }]}>
            {value}
          </Text>
          {distance && <Text style={[s.strong, { fontSize: 26, lineHeight: 32 }]}>km</Text>}
        </View>
      </View>
      {!!(activity.targetKm || target) && (quiet
        ? <View style={{ gap: 12 }}>
            <View style={{ height: 3, backgroundColor: colors.line }}>
              <View style={{ height: 3, width: `${Math.min(1, ratio) * 100}%`, backgroundColor: colors.accent }} />
            </View>
            <Text style={s.label}>{remaining > 0 ? goal + ' practice' : clock(elapsed) + ' elapsed'}</Text>
          </View>
        : <Scale ratio={ratio} left={reached ? clock(elapsed) + ' elapsed' : Math.floor(ratio * 100) + '%'} right={goal + (ratio >= 1 ? ' reached' : ' goal')} />)}
      {distance && <View style={[s.row, s.rule, { paddingBottom: 20 }]}>
        <Reading label="Time" value={clock(elapsed)} />
        <Reading label="Pace" value={pace} unit="/km" />
        <Reading label="Avg HR" value={String(session.avgHr ?? '–')} unit="bpm" />
      </View>}
      {!!activity.notes && <Text style={s.body}>{activity.notes}</Text>}
    </View>
    {distance && <View style={{ gap: 10 }}>
      <Tap label="Edit readings" style={{ ...s.spread, ...s.rule, minHeight: 52 }} onPress={edit}>
        <View style={s.row}><Icon name="edit-3" size={18} /><Text style={s.strong}>Edit readings</Text></View>
        {session.rpe != null && <Text style={s.detail}>Effort {session.rpe}/10</Text>}
        <Icon name="chevron-right" size={18} />
      </Tap>
      {Platform.OS === 'web' && <Gps controls={controls} />}
    </View>}
  </Frame>
}

function Gps({ controls }: { controls: Controls }) {
  const active = running(controls.session)
  const [enabled, setEnabled] = useState(false)
  const [hint, setHint] = useState('')
  const latest = useRef(controls)
  useEffect(() => { latest.current = controls }, [controls])

  useEffect(() => {
    if (!active || !enabled) return
    const geo = navigator.geolocation
    function fail() {
      setEnabled(false)
      setHint('GPS unavailable. Enter your distance in Edit readings.')
    }
    if (!geo) return fail()
    let last: GeolocationPosition | undefined
    let stopped = false
    const id = geo.watchPosition(position => {
      if (stopped || document.hidden) return
      const { latitude, longitude, accuracy } = position.coords
      if (accuracy > 35) return setHint('Weak GPS signal. Waiting for a clearer reading.')
      setHint('Tracking while this screen is visible. Only distance is saved.')
      if (last) {
        const north = latitude - last.coords.latitude
        const east = (longitude - last.coords.longitude) * Math.cos(latitude * Math.PI / 180)
        const metres = Math.hypot(north, east) * 111195
        if (metres < Math.max(5, accuracy * 0.7)) return
        const dt = (position.timestamp - last.timestamp) / 1000
        if (dt > 0 && metres / dt < 25) {
          const { session, save } = latest.current
          save(update(session, { distanceKm: Math.round((session.distanceKm ?? 0) * 1000 + metres) / 1000 }))
        }
      }
      last = position
    }, fail, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 })
    const reset = () => { last = undefined }
    document.addEventListener('visibilitychange', reset)
    return () => {
      stopped = true
      geo.clearWatch(id)
      document.removeEventListener('visibilitychange', reset)
    }
  }, [enabled, active])

  return <View style={s.row}>
    <Tap label={enabled ? 'Stop GPS' : 'Use GPS'} selected={enabled} onPress={() => {
      setEnabled(!enabled)
      setHint(enabled ? '' : 'Waiting for GPS…')
    }} style={{ ...s.row, gap: 8, minHeight: 48 }}>
      <Icon name="navigation" size={18} color={enabled ? colors.accent : colors.ink} />
      <Text style={s.strong}>{enabled ? 'Stop GPS' : 'Use GPS'}</Text>
    </Tap>
    <Text style={[s.detail, s.grow]}>{enabled && !active ? 'GPS paused' : hint || 'Keep this screen open. Only distance is saved.'}</Text>
  </View>
}
