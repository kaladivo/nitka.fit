import { useEffect, useRef, useState } from 'react'
import { Text, View } from 'react-native'
import type { Activity, FitnessRecord, ProfileStore, Session } from '../../shared/types'
import { Action, colors, fonts, Icon, Mark, styles, Tap } from './ui'
import { type Entry, entries, id, schedule, timestamp, upsert, ymd } from './record'
import { closeConsent, isConsent, open, startOffline } from './platform'
import { updateAction, type Update } from './updates'
import Connections from './Connections'
import Week from './Week'
import Live from './Live'
import Planner from './Planner'
import Preview from './Preview'
import RecordBook from './RecordBook'
import Settings, { Restore } from './Settings'

const tabs = [['Plan', 'calendar'], ['Record', 'book-open'], ['Settings', 'settings']] as const
type Tab = typeof tabs[number][0]
type Screen = { kind: 'restore' | 'connections' } | { kind: 'plan'; initial?: Activity }
  | { kind: 'preview' | 'live'; activityId: string; sessionId?: string }

export default function App() {
  const [store, setStore] = useState<ProfileStore>()
  const [error, setError] = useState(false)
  const [offlineError, setOfflineError] = useState(false)
  const [update, setUpdate] = useState<Update>()
  function load() {
    setError(false)
    open().then(setStore).catch(() => setError(true))
  }
  useEffect(() => {
    load()
    return startOffline(setUpdate, () => setOfflineError(true))
  }, [])
  async function restore(phrase: string) {
    await store?.close()
    try {
      setStore(await open(phrase))
    } catch (e) {
      try { setStore(await open()) }
      catch { setStore(undefined); setError(true) }
      throw e
    }
  }
  return <View style={{ flex: 1, width: '100%', maxWidth: 580, marginHorizontal: 'auto', backgroundColor: colors.bg }}>
    {offlineError && <Text style={[styles.hint, {padding: 10}]}>Couldn’t install offline support. Reopen Nitka while online to try again.</Text>}
    {store ? <Tracker store={store} restore={restore} update={update} /> :
      <View style={[styles.page, { alignItems: 'center', justifyContent: 'center' }]}>
        <Mark size={87} />
        {error ? <>
          <Text style={styles.heading}>Can’t open this profile</Text>
          <Text style={styles.body}>Make sure this browser allows storage, then try again outside private browsing. Keep your site data until you’ve backed up your phrase.</Text>
          <Action title="Try again" onPress={load} />
        </> : <Text style={styles.label}>Opening Nitka…</Text>}
      </View>}
  </View>
}

function UpdateBanner() {
  const [dismissed, dismiss] = useState(false)
  if (dismissed) return null
  return <View style={{ ...styles.row, backgroundColor: colors.ink, paddingLeft: 20, paddingRight: 10, gap: 9 }}>
    <Icon name="download" color={colors.accent} size={17} />
    <Text accessibilityLiveRegion="polite" style={[styles.grow, styles.detail, { color: colors.bg, paddingVertical: 9 }]}>
      Nitka will update after your session.
    </Text>
    <Tap label="Dismiss update notice" onPress={() => dismiss(true)} style={styles.touch}>
      <Icon name="x" color={colors.bg} size={18} />
    </Tap>
  </View>
}

function Tracker({ store, restore, update }: { store: ProfileStore; restore: (phrase: string) => Promise<void>; update?: Update }) {
  const [record, setRecord] = useState(() => store.snapshot())
  const pending = useRef(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<Tab>('Plan')
  const [date, select] = useState(() => ymd())
  const [screen, setScreen] = useState<Screen | undefined>(() => isConsent() ? { kind: 'connections' } : undefined)
  const all = entries(record)
  const onPlan = !screen && tab === 'Plan'
  const action = updateAction(update, record.sessions, onPlan && !saving && !error)
  useEffect(() => {
    if (!action || action === 'defer' || pending.current) return
    if (action === 'reload') window.location.reload()
    else action.postMessage('SKIP_WAITING')
  }, [action])

  useEffect(() => {
    function refresh() {
      if (!pending.current) setRecord(store.snapshot())
    }
    const unsubscribe = store.subscribe(refresh)
    refresh()
    return unsubscribe
  }, [store])

  async function save(next: FitnessRecord) {
    setRecord(next)
    pending.current++
    setSaving(true)
    try { await store.save(next, record) }
    catch {
      setError('Couldn’t save your last change. Check the record and try again.')
    } finally {
      if (!--pending.current) {
        setRecord(store.snapshot())
        setSaving(false)
      }
    }
  }

  const close = () => setScreen(undefined)
  const connect = () => setScreen({ kind: 'connections' })
  const recover = () => setScreen({ kind: 'restore' })
  function show(entry: Entry, kind: 'live' | 'preview' = 'preview') {
    setScreen({kind, activityId: entry.activity.id, sessionId: entry.session?.id})
  }
  function saveSession(session: Session) {
    save({ ...record, sessions: upsert(record.sessions, session) })
  }
  function content() {
    if (screen?.kind === 'restore') return <Restore back={close} restore={async phrase => {
      await restore(phrase)
      select(ymd())
      setTab('Plan')
      close()
    }} />
    if (screen?.kind === 'connections') return <Connections store={store} onClose={() => {
      if (isConsent()) closeConsent()
      close()
    }} />
    if (screen?.kind === 'plan') return <Planner date={screen.initial?.date ?? date} initial={screen.initial}
      onBack={close} onSave={(item, count, interval) => {
        save({ ...record, plans: schedule(record.plans, item, count, interval) })
        select(item.date)
        close()
      }} />
    if (screen?.kind === 'live' || screen?.kind === 'preview') {
      const current = all.find(entry => screen.sessionId ? entry.session?.id === screen.sessionId : entry.activity.id === screen.activityId)
      if (!current) return <View style={styles.page}>
        <Text style={styles.body}>This session is no longer available.</Text>
        <Action title="Go back" onPress={close} />
      </View>
      const { activity, session } = current
      if (screen.kind === 'live' && session) return <Live activity={activity} session={session} record={record}
        save={saveSession} onClose={close} />
      return <Preview entry={current} onBack={close} edit={() => setScreen({ kind: 'plan', initial: activity })}
        start={() => {
          const active: Session = session ?? {
            version: 1, id: id(), activity: activity.activity, plannedActivityId: activity.id,
            startedAt: timestamp(), status: 'in_progress',
          }
          if (!session) saveSession(active)
          select(active.startedAt!.slice(0, 10))
          show({ ...current, session: active }, 'live')
        }}
        skip={() => {
          saveSession({version: 1, id: id(), activity: activity.activity, status: 'skipped', plannedActivityId: activity.id})
          close()
        }}
        undo={() => {
          save({ ...record, sessions: record.sessions.filter(s => s.id !== session?.id) })
          close()
        }} />
    }
    if (tab === 'Record') return <RecordBook record={record} entries={all} save={save} open={show} />
    if (tab === 'Settings') return <Settings store={store} record={record} connect={connect} restore={recover} />
    return <Week record={record} entries={all} date={date} select={select} add={value => {
      select(value)
      setScreen({kind: 'plan'})
    }}
      open={item => show(item, item.session?.status === 'in_progress' ? 'live' : 'preview')} connect={connect} restore={recover} />
  }

  return <>
    {action === 'defer' && (onPlan || screen?.kind === 'live') && <UpdateBanner />}
    {!!error && <Tap onPress={() => setError('')} style={{ ...styles.row, padding: 14 }}>
      <Text style={[styles.hint, styles.grow]} accessibilityRole="alert">{error}</Text>
      <Icon name="x" />
    </Tap>}
    {content()}
    {!screen && <View style={{ ...styles.row, gap: 0, borderTopColor: colors.line, borderTopWidth: 1 }}>
      {tabs.map(([name, icon]) => {
        const color = tab === name ? colors.ink : colors.muted
        return <Tap key={name} onPress={() => setTab(name)} label={name} selected={tab === name}
          style={{ ...styles.grow, ...styles.touch, paddingBottom: 10, gap: 6 }}>
          <View style={{ height: 3, width: 35, marginBottom: 5, backgroundColor: tab === name ? colors.accent : 'transparent' }} />
          <Icon name={icon} color={color} />
          <Text style={{ fontFamily: fonts.body, fontWeight: tab === name ? '700' : '500', fontSize: 12, color }}>{name}</Text>
        </Tap>
      })}
    </View>}
  </>
}
