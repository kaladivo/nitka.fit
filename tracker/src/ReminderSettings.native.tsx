import DateTimePicker from '@react-native-community/datetimepicker'
import { useEffect, useRef, useState } from 'react'
import { AppState, Linking, Switch, Text, View } from 'react-native'
import type { FitnessRecord, ProfileStore } from '../../shared/types'
import { pushConfigured } from './alerts.native'
import { dateText } from './record'
import { reminderSnapshot, type ReminderDevice, type ReminderSettings } from './reminders'
import { Action, colors, Page, styles as s } from './ui'

export default function Reminders({ device, record, store, back }: {
  device: ReminderDevice; record: FitnessRecord; store: ProfileStore; back: () => void
}) {
  const [values, setValues] = useState<ReminderSettings>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const revision = useRef(0)
  const enabled = !!store.alertState?.installation
  async function assistantAlerts(on: boolean) {
    setBusy(true)
    setError('')
    try {
      await store.toggleAlerts?.(on)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Couldn’t update assistant alerts.')
    } finally {
      setValues(await device.reminderSettings().catch(() => values))
      setBusy(false)
    }
  }
  useEffect(() => {
    function refresh() {
      const current = revision.current
      device.reminderSettings().then(settings => {
        if (current === revision.current) {
          setValues(settings)
          setError('')
        }
      }).catch(() => setError('Couldn’t load reminders.'))
    }
    refresh()
    const listener = AppState.addEventListener('change', state => { if (state === 'active') refresh() })
    return () => listener.remove()
  }, [device])

  async function change(name: 'planned' | 'paused' | 'minute', value: number) {
    const current = ++revision.current
    if (name === 'minute' && values) setValues({ ...values, minute: value })
    setBusy(true)
    setError('')
    try {
      const settings = await device.setReminders(name, value)
      if (current === revision.current) setValues(settings)
    } catch {
      if (current === revision.current) {
        setValues(values)
        setError('Couldn’t update reminders. Try again.')
      }
    } finally {
      if (current === revision.current) setBusy(false)
    }
  }
  function option(key: 'planned' | 'paused', label: string, detail: string) {
    return <View style={[s.spread, s.rule, { paddingVertical: 16 }]}>
      <View style={s.grow}>
        <Text style={s.strong}>{label}</Text>
        <Text style={s.detail}>{detail}</Text>
      </View>
      <Switch accessibilityLabel={label} accessibilityHint={detail} trackColor={{ true: colors.accent }}
        disabled={busy || values?.denied} value={!!values?.[key] && !values.denied}
        onValueChange={enabled => change(key, Number(enabled))} />
    </View>
  }
  const time = new Date()
  const minute = values?.minute ?? 0
  time.setHours(0, minute, 0, 0)
  const next = values?.planned && !values.denied && reminderSnapshot(record).days
    .sort((a, b) => a.date.localeCompare(b.date))[0]
  return <Page title="Reminders" label="Settings" onBack={back}>
    {values && <>
      <View>
        <Text style={s.label}>On this iPhone</Text>
        {option('planned', 'Planned workouts', 'One reminder on days with a workout. Rest days stay quiet.')}
        {values.planned && !values.denied && <View style={[s.rule, { gap: 8, paddingVertical: 14 }]}>
          <View style={s.spread}>
            <Text style={s.strong}>Reminder time</Text>
            <DateTimePicker mode="time" value={time} themeVariant="light"
              onValueChange={(_, date) => change('minute', date.getHours() * 60 + date.getMinutes())} />
          </View>
          <Text style={s.detail}>Uses local time when you travel.</Text>
        </View>}
        {option('paused', 'Paused workouts', 'Remind me once, an hour after I pause a workout on this iPhone.')}
        <View style={[s.spread, s.rule, { paddingVertical: 16 }]}>
          <View style={s.grow}>
            <Text style={s.strong}>Assistant alerts</Text>
            <Text style={s.detail}>{!pushConfigured && !enabled ? 'Push is unavailable in this build. You can still review changes in Plan.'
              : !store.connections.length && !enabled ? 'Connect an assistant in Settings → Connections first.'
              : 'Get a private alert when an assistant edits your plan. Expo and Apple deliver it without workout details.'}</Text>
          </View>
          <Switch accessibilityLabel="Assistant alerts" trackColor={{ true: colors.accent }}
            disabled={busy || (!enabled && (!pushConfigured || !store.connections.length || values.denied))}
            value={enabled} onValueChange={assistantAlerts} />
        </View>
      </View>
      {values.denied || (values.planned || values.paused || enabled) && !values.lockScreen ? <>
        <Text style={s.body}>{values.denied ? 'Notifications are off for Nitka.' : 'Lock Screen notifications are off.'}</Text>
        <Action title="Open iOS Settings" icon="external-link" tone="outline" onPress={() => void Linking.openSettings()} />
      </> : next && <View style={{ gap: 6 }}>
        <Text style={s.label}>Next planned workout</Text>
        <Text style={s.strong}>{next.title} · {dateText(next.date)}</Text>
      </View>}
      <Text style={s.detail}>Nitka schedules the next 14 days when you open the app. Changes from other devices appear after sync.</Text>
    </>}
    {!!error && <Text accessibilityRole="alert" style={s.hint}>{error}</Text>}
  </Page>
}
