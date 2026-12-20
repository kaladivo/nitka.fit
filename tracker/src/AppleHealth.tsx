import { AppState, Pressable, Text, View } from 'react-native'
import { createContext, useContext, useEffect, useReducer, useState } from 'react'
import type { ProfileStore, Session } from '../../shared/types'
import { activities, HealthExports, type Entry, type Choice } from './health'
import { healthDevice } from './platform'
import { Action, Icon, Mark, Page, styles as s, Tap } from './ui'

export const Health = createContext<{ health?: HealthExports }>({})

export function useHealthExports(store: ProfileStore) {
  const [, changed] = useReducer(value => value + 1, 0)
  const [health] = useState(() => healthDevice && new HealthExports(healthDevice, store, changed))
  useEffect(() => {
    if (!health) return
    const refresh = () => store.deleted ? health.clear() : health.refresh()
    const subscription = store.subscribe(refresh)
    const logout = store.onLogout(() => health.clear())
    const listener = AppState.addEventListener('change', state => { if (state === 'active') refresh() })
    refresh()
    return () => { subscription(); logout(); listener.remove() }
  }, [store, health])
  return health
}

export function healthStatus({ access, connected }: HealthExports) {
  if (!access.available) return 'Unavailable'
  if (!connected) return 'Off'
  if (!access.mindful && !access.workouts) return 'No access'
  return access.mindful && access.workouts && access.distance ? 'Connected' : 'Partial access'
}

export function HealthSettings({ health, back }: { health: HealthExports; back: () => void }) {
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const { access, connected, error } = health
  const path = 'Settings → Privacy & Security → Health → Nitka'
  if (confirm) return <Page title="Disconnect?" label="Apple Health" onBack={() => setConfirm(false)}
    footer={<>
      <Action title="Disconnect Apple Health" tone="danger" onPress={() => { health.disconnect(); setConfirm(false) }} />
      <Action title="Cancel" tone="outline" onPress={() => setConfirm(false)} />
    </>}>
    <Text style={s.body}>Nitka will stop saving new sessions to Apple Health. You won’t be able to retry earlier failed exports.</Text>
    <Text style={s.body}>Past copies stay in Apple Health. Your assistants stay connected.</Text>
    <Text style={s.detail}>To revoke iOS permissions, open {path}.</Text>
  </Page>
  function permission(icon: 'layers' | 'activity' | 'sun', title: string, detail: string, allowed: boolean) {
    return <View style={[s.row, s.rule, { paddingVertical: 15 }]}>
      <Icon name={icon} />
      <View style={s.grow}>
        <Text style={s.strong}>{title}</Text>
        <Text style={s.detail}>{detail}</Text>
      </View>
      {connected && <Text style={s.label}>{allowed ? 'Allowed' : 'Off'}</Text>}
    </View>
  }
  return <Page title="Apple Health" label="This iPhone" onBack={busy ? undefined : back}
    footer={connected ? <Action title="Disconnect Apple Health" tone="outline" onPress={() => setConfirm(true)} />
      : access.available && <Action title={busy ? 'Connecting…' : 'Connect Apple Health'} disabled={busy}
        onPress={async () => { setBusy(true); await health.connect(); setBusy(false) }} />}>
    <View style={s.row}>
      <View style={[s.grow, { gap: 5 }]}>
        {connected && <Text style={s.label}>{healthStatus(health)}</Text>}
        <Text style={s.body}>{access.available ? 'Save a copy when you finish a session on this iPhone.' : 'Apple Health isn’t available on this device.'}</Text>
      </View>
      <Mark size={60} />
    </View>
    {!!error && <Text style={s.hint} accessibilityRole="alert">{error}</Text>}
    <View>
      {permission('layers', 'Workouts', 'Strength, running and walking times', access.workouts)}
      {permission('activity', 'Walking + Running Distance', 'Optional, requires Workouts', access.distance)}
      {permission('sun', 'Mindful Minutes', 'Meditation time', access.mindful)}
    </View>
    <View style={[s.row, { alignItems: 'flex-start' }]}>
      <Icon name="lock" size={18} />
      <Text style={[s.detail, s.grow]}>Nitka won’t read Apple Health or send it your sets, weights or notes. Connected assistants can still access your Nitka record.</Text>
    </View>
    <Text style={s.detail}>Manage access in iPhone {path}. Each account connects separately on this iPhone.</Text>
  </Page>
}

function summary(entry: Entry) {
  const time = (ms: number) => new Date(ms).toLocaleTimeString('en-GB')
  const date = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  const endDate = date(entry.end) === date(entry.start) ? '' : date(entry.end) + ', '
  const interval = date(entry.start) + ', ' + time(entry.start) + '–' + endDate + time(entry.end)
  const distance = entry.km ? ' · ' + entry.km + ' km' : ''
  return activities[entry.activity] + distance + '\nActive time · ' + interval
}

export function HealthChoice({ choice, checked, toggle, distanceOff }: {
  choice: Choice; checked: boolean; toggle: () => void; distanceOff: boolean
}) {
  if ('reason' in choice) return <Text style={s.detail}>Nitka only. {choice.reason}</Text>
  return <Pressable accessibilityRole="checkbox" aria-checked={checked} onPress={toggle}
    style={[s.row, { minHeight: 44, paddingBottom: 4 }]}>
    <Icon name={checked ? 'check-square' : 'square'} />
    <View style={s.grow}>
      <Text style={s.strong}>Save to Apple Health</Text>
      <Text style={s.detail}>{checked ? summary(choice.entry) : 'This session stays in Nitka.'}</Text>
      {checked && choice.entry.activity !== 'meditation' && <Text style={s.detail}>
        {distanceOff ? 'Distance is off. ' : ''}Uncheck if your Watch already recorded it.
      </Text>}
    </View>
  </Pressable>
}

export function HealthReceipt({ session }: { session: Session }) {
  const { health } = useContext(Health)
  const item = health?.receipts.get(session.id)
  if (!health || !item || session.status !== 'completed') return null
  const saving = health.saving.has(session.id)
  return <View style={[s.rule, { paddingVertical: 14, gap: 8 }]}>
    <Text style={s.label}>Apple Health · This iPhone</Text>
    {item.status === 'saved' ? <>
      <Text style={s.strong}>Saved to Apple Health</Text>
      <Text style={s.detail}>{summary(item.entry)}{'\n'}Source: Nitka</Text>
      <Text style={s.detail}>Later edits and deletions in Nitka won’t change this copy.</Text>
    </> : item.status === 'skipped' ? <Text style={s.detail}>Saved in Nitka only. {item.reason}</Text>
      : item.status === 'cancelled' ? <Text style={s.detail}>{item.reason}</Text>
      : saving ? <Text style={s.detail}>Saving to Apple Health…</Text> : <>
        <Text style={s.hint}>Apple Health save unconfirmed. Your session is safe in Nitka.</Text>
        <Action title="Try again" tone="outline" onPress={() => void health.retry(session.id)} />
      </>}
  </View>
}

export function HealthBanner({ sessions, open }: { sessions: Session[]; open: (id: string) => void }) {
  const { health } = useContext(Health)
  const failed = sessions.find(s => health?.receipts.get(s.id)?.status === 'pending' && !health.saving.has(s.id))
  if (!failed) return null
  return <Tap label="Review Apple Health export" onPress={() => open(failed.id)} style={{ ...s.row, padding: 14 }}>
    <Text accessibilityRole="alert" style={[s.hint, s.grow]}>Apple Health save unconfirmed</Text>
    <Text style={s.strong}>Review</Text><Icon name="chevron-right" />
  </Tap>
}
