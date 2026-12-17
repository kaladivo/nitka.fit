import { useEffect, useRef, useState } from 'react'
import { Text, View } from 'react-native'
import type { Activity, FitnessRecord, ProfileRequest, ProfileStore, Session } from '../../shared/types'
import { Action, colors, fonts, Icon, Mark, styles, Tap, useDesktop } from './ui'
import { type Entry, entries, id, ongoingSessions, schedule, timestamp, upsert, ymd } from './record'
import { closeConsent, isConsent, open, startOffline } from './platform'
import { updateAction, type Update } from './updates'
import Connections from './Connections'
import Week from './Week'
import SessionBanner from './SessionBanner'
import Live from './Live'
import Planner from './Planner'
import Preview from './Preview'
import RecordBook, { type RecordPage } from './RecordBook'
import Settings, { Logout, type SettingsPage } from './Settings'
import { Backup, Login, Welcome } from './Account'
import { offerPasswordSave } from './password'

const tabs = [['Plan', 'calendar'], ['Record', 'book-open'], ['Settings', 'settings']] as const
type Tab = typeof tabs[number][0]
type Screen = { kind: 'connections' | 'logout' } | { kind: 'backup'; fromLogout?: boolean } | { kind: 'plan'; initial?: Activity }
  | { kind: 'record'; page: RecordPage } | { kind: 'settings'; page: SettingsPage }
  | { kind: 'preview' | 'live'; activityId: string; sessionId?: string; fromHistory?: boolean }

type AccountState =
  | { page: 'loading' | 'login' }
  | { page: 'unavailable'; error: string }
  | { page: 'welcome'; error?: string }
  | { page: 'tracker'; store: ProfileStore }

export default function App() {
  const desktop = useDesktop()
  const [account, setAccount] = useState<AccountState>({ page: 'loading' })
  const opening = useRef<AbortController | null>(null)
  const [savingPassword, setSavingPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [offlineError, setOfflineError] = useState(false)
  const [update, setUpdate] = useState<Update>()
  const store = 'store' in account ? account.store : undefined

  async function load(request?: ProfileRequest) {
    if (opening.current) return
    const controller = new AbortController()
    opening.current = controller
    setBusy(true)
    try {
      const current = await open(request)
      if (controller.signal.aborted) {
        void current?.close()
        return
      }
      if (!current) {
        if (request) throw new Error('Couldn’t open this account. Please try again.')
        setAccount({ page: isConsent() ? 'login' : 'welcome' })
        return
      }
      setAccount({ page: 'tracker', store: current })
      if (request?.type === 'create') {
        setSavingPassword(true)
        void offerPasswordSave(current).finally(() => setSavingPassword(false))
      }
    } catch (error) {
      if (controller.signal.aborted) return
      if (request?.type === 'login') throw error
      const message = error instanceof Error && error.message || 'Couldn’t open this account. Please try again.'
      setAccount({ page: request ? 'welcome' : 'unavailable', error: message })
    } finally {
      if (!controller.signal.aborted) {
        opening.current = null
        setBusy(false)
      }
    }
  }

  useEffect(() => {
    void load()
    const stop = startOffline(setUpdate, () => setOfflineError(true))
    return () => {
      opening.current?.abort()
      opening.current = null
      stop?.()
    }
  }, [])

  useEffect(() => {
    if (!store) return
    const unsubscribe = store.onLogout(() => {
      if (isConsent()) closeConsent()
      setAccount({ page: 'welcome' })
    })
    return () => {
      unsubscribe()
      void store.close()
    }
  }, [store])

  useEffect(() => {
    if (account.page === 'welcome' && !account.error && !isConsent() && !busy && update) applyUpdate(update)
  }, [account, busy, update])

  function content() {
    switch (account.page) {
      case 'welcome':
        return <Welcome busy={busy} error={account.error} create={() => load({ type: 'create' })}
          login={() => setAccount({ page: 'login' })} />
      case 'login':
        return <Login submit={secret => load({ type: 'login', secret })} back={() => {
          if (isConsent()) closeConsent()
          setAccount({ page: 'welcome' })
        }} />
      case 'tracker':
        return <Tracker key={account.store.accountId} store={account.store} update={savingPassword ? undefined : update} />
      default:
        return <View style={[styles.page, { alignItems: 'center', justifyContent: 'center' }]}>
          <Mark size={87} />
          {account.page === 'unavailable' ? <>
            <Text style={styles.heading}>Can’t open Nitka</Text>
            <Text style={styles.body}>{account.error} Keep your site data until you’ve backed up your recovery secret.</Text>
            <Action title="Try again" disabled={busy} onPress={() => load()} />
          </> : <Text style={styles.label}>Opening Nitka…</Text>}
        </View>
    }
  }
  return <View style={{ flex: 1, width: '100%', maxWidth: desktop ? undefined : 580, marginHorizontal: 'auto', backgroundColor: colors.bg }}>
    {offlineError && <Text accessibilityRole="alert" style={[styles.hint, {padding: 10}]}>Couldn’t install offline support. Reopen Nitka while online to try again.</Text>}
    {content()}
  </View>
}

function applyUpdate(update: Update) {
  if (update === 'reload') window.location.reload()
  else update.postMessage('SKIP_WAITING')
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

function Tracker({ store, update }: { store: ProfileStore; update?: Update }) {
  const desktop = useDesktop()
  const [record, setRecord] = useState(() => store.snapshot())
  const pending = useRef(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<Tab>('Plan')
  const [date, select] = useState(() => ymd())
  const [screen, setScreen] = useState<Screen | undefined>(() => isConsent() ? { kind: 'connections' } : undefined)
  const all = entries(record)
  const ongoing = screen ? [] : ongoingSessions(all)
  const onPlan = !screen && tab === 'Plan'
  const action = updateAction(update, record.sessions, onPlan && !saving && !error)
  useEffect(() => {
    if (!action || action === 'defer' || pending.current) return
    applyUpdate(action)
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
  const recordPage = (page?: RecordPage) => setScreen(page ? { kind: 'record', page } : undefined)
  const connect = () => setScreen({ kind: 'connections' })
  async function logout() {
    if (pending.current || error) throw new Error('Check your latest changes are saved before logging out.')
    await store.logout()
  }
  function show(entry: Entry, kind: 'live' | 'preview' = 'preview') {
    const fromHistory = screen?.kind === 'record' || (screen?.kind === 'preview' && screen.fromHistory)
    setScreen({ kind, activityId: entry.activity.id, sessionId: entry.session?.id, fromHistory })
  }
  function saveSession(session: Session) {
    save({ ...record, sessions: upsert(record.sessions, session) })
  }
  function content() {
    if (screen?.kind === 'logout') return <Logout back={close} logout={logout}
      backup={() => setScreen({ kind: 'backup', fromLogout: true })} />
    if (screen?.kind === 'backup') return <Backup store={store}
      done={() => setScreen(screen.fromLogout ? { kind: 'logout' } : undefined)} />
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
      const back = screen.fromHistory ? () => recordPage({ kind: 'sessions' }) : close
      const current = all.find(entry => screen.sessionId ? entry.session?.id === screen.sessionId : entry.activity.id === screen.activityId)
      if (!current) return <View style={[styles.page, desktop && styles.desktopPage, desktop && { maxWidth: 580 }]}>
        <Text style={styles.body}>This session is no longer available.</Text>
        <Action title="Go back" onPress={back} />
      </View>
      const { activity, session } = current
      function removeSession() {
        save({ ...record, sessions: record.sessions.filter(s => s.id !== session?.id) })
        back()
      }
      if (screen.kind === 'live' && session) return <Live activity={activity} session={session} record={record}
        save={saveSession} discard={removeSession} onClose={back} />
      return <Preview entry={current} onBack={back} edit={() => setScreen({ kind: 'plan', initial: activity })}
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
        undo={removeSession} />
    }
    if (tab === 'Record') return <RecordBook record={record} entries={all} save={save} open={show}
      page={screen?.kind === 'record' ? screen.page : undefined} navigate={recordPage} />
    if (tab === 'Settings') return <Settings record={record} connect={connect}
      page={screen?.kind === 'settings' ? screen.page : undefined}
      setPage={page => setScreen(page ? { kind: 'settings', page } : undefined)}
      backup={() => setScreen({ kind: 'backup' })} logout={() => setScreen({ kind: 'logout' })} />
    return <Week record={record} entries={all} date={date} select={select} add={value => {
      select(value)
      setScreen({kind: 'plan'})
    }}
      open={item => show(item, item.session?.status === 'in_progress' ? 'live' : 'preview')} connect={connect} />
  }

  return <View style={[styles.grow, desktop && { flexDirection: 'row' }]}>
    {desktop && !screen && <View accessibilityRole="navigation" style={{
      width: 204, paddingTop: 40, borderRightWidth: 1, borderColor: colors.line, gap: 48,
    }}>
      <View style={[styles.row, { paddingHorizontal: 26, gap: 10 }]}>
        <Mark size={39} />
        <Text style={{ ...styles.strong, fontSize: 29, lineHeight: 34, letterSpacing: -1.2, fontWeight: '700' }}>Nitka</Text>
      </View>
      <View style={{ gap: 4 }}>
        {tabs.map(([name, icon]) => {
          const selected = tab === name
          const color = selected ? colors.ink : colors.muted
          return <Tap key={name} onPress={() => setTab(name)} label={name} current={selected}
            style={{ ...styles.row, height: 50, paddingLeft: 26, gap: 14, borderLeftWidth: 4,
              borderLeftColor: selected ? colors.accent : 'transparent' }}>
            <Icon name={icon} color={color} size={20} />
            <Text style={{ ...styles.strong, color, fontWeight: selected ? '700' : '500' }}>{name}</Text>
          </Tap>
        })}
      </View>
    </View>}
    <View role="main" style={styles.grow}>
      {action === 'defer' && (onPlan || screen?.kind === 'live') && <UpdateBanner />}
      {!!error && <Tap onPress={() => setError('')} style={{ ...styles.row, padding: 14 }}>
        <Text style={[styles.hint, styles.grow]} accessibilityRole="alert">{error}</Text>
        <Icon name="x" />
      </Tap>}
      {content()}
      {ongoing.length > 0 && <SessionBanner sessions={ongoing} open={item => show(item, 'live')} />}
    </View>
    {!desktop && !screen && <View accessibilityRole="navigation" style={{ ...styles.row, gap: 0, borderTopColor: colors.line, borderTopWidth: 1 }}>
      {tabs.map(([name, icon]) => {
        const color = tab === name ? colors.ink : colors.muted
        return <Tap key={name} onPress={() => setTab(name)} label={name} current={tab === name}
          style={{ ...styles.grow, ...styles.touch, paddingBottom: 10, gap: 6 }}>
          <View style={{ height: 3, width: 35, marginBottom: 5, backgroundColor: tab === name ? colors.accent : 'transparent' }} />
          <Icon name={icon} color={color} />
          <Text style={{ fontFamily: fonts.body, fontWeight: tab === name ? '700' : '500', fontSize: 12, color }}>{name}</Text>
        </Tap>
      })}
    </View>}
  </View>
}
