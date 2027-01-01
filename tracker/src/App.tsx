import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Platform, Text, View } from 'react-native'
import type { FitnessRecord, ProfileRequest, ProfileStore, Session } from '../../shared/types'
import { Action, colors, fonts, Icon, Mark, styles, Tap, useDesktop } from './ui'
import { type Entry, entries, id, ongoingSessions, planEntries, schedule, timestamp, upsert, ymd } from './record'
import { feedback, closeConsent, isConsent, open, startOffline, watchLinks } from './platform'
import type { AppLink } from './links'
import type { Update } from './updates'
import Connections, { OpenOnPhone } from './Connections'
import Week from './Week'
import PlanChanges from './PlanChanges'
import { planReview } from './planReview'
import SessionBanner from './SessionBanner'
import { Health, HealthBanner, useHealthExports } from './AppleHealth'
import Live, { type LivePage } from './Live'
import { SetEditor, type SetTarget } from './live/SetEditor'
import { running, toggleTimer, type SetEntry } from './live/model'
import { workoutGuard } from './live/reconcile'
import { completionCue, restAgain, type Cue } from './live/feedback'
import { meditationBells } from './live/bell'
import { useNavigation } from './navigation'
import { byId } from '../../shared/exercises'
import { linkExercise, type ExerciseRef } from './exercises/library'
import { ExerciseDetails, ShowExercise } from './exercises/Details'
import MoveWorkout from './MoveWorkout'
import { reminderDestination, unchangedPlan } from './reminders'
import Food from './food/Food'
import type { FoodPage } from './food/model'
import Planner from './Planner'
import Preview from './Preview'
import RecordBook, { type RecordPage } from './RecordBook'
import { revoke } from './connections/api'
import { NoticePage, revision, Signup, type Notice } from './Notices'
import Settings, { DeleteAccount, Logout, type SettingsPage } from './Settings'
import { Backup, Login, Welcome } from './Account'
import { offerPasswordSave } from './password'

const tabs = [['Plan', 'calendar'], ['Food', 'coffee'], ['Record', 'book-open'], ['Settings', 'settings']] as const
type Tab = typeof tabs[number][0]
type Screen = { kind: 'logout' | 'backup' } | { kind: 'approve'; request: string } | { kind: 'connections'; explorer?: boolean }
  | { kind: 'changes'; event?: string }
  | { kind: 'move'; activityId: string; date: string }
  | { kind: 'plan'; activityId?: string; date: string; type?: string }
  | { kind: 'record'; page: RecordPage } | { kind: 'food'; page: FoodPage } | { kind: 'settings'; page: SettingsPage }
  | { kind: 'preview' | 'live'; activityId: string; sessionId?: string; page?: LivePage; cancel?: boolean; editing?: SetTarget }
type Route = { tab: Tab; screen?: Screen; exercise?: ExerciseRef }

type AccountState =
  | { page: 'loading' }
  | { page: 'unavailable'; error: string }
  | { page: 'welcome'; error?: string }
  | { page: 'tracker'; store: ProfileStore; backup?: boolean }

export default function App() {
  const desktop = useDesktop()
  const [account, setAccount] = useState<AccountState>({ page: 'loading' })
  const opening = useRef<AbortController | null>(null)
  const [savingPassword, setSavingPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [offlineError, setOfflineError] = useState(false)
  const [update, setUpdate] = useState<Update>()
  const store = 'store' in account ? account.store : undefined

  const [link, setLink] = useState<AppLink>()
  useLayoutEffect(() => watchLinks(setLink), [])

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
        setAccount({ page: 'welcome' })
        return
      }
      const created = request?.type === 'create'
      setAccount({ page: 'tracker', store: current, backup: created && Platform.OS === 'ios' })
      if (created && Platform.OS === 'web') {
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
      setLink(undefined)
      setAccount({ page: 'welcome' })
    })
    return () => {
      unsubscribe()
      void store.close()
    }
  }, [store])

  function content() {
    switch (account.page) {
      case 'welcome':
        if (link?.kind === 'approve') return <Login back={() => setLink(undefined)}
          handoff={<Text style={styles.detail}>Log in to review the assistant request. Go back to cancel.</Text>}
          submit={secret => load({ type: 'login', secret })} />
        return <SignedOut busy={busy} error={account.error} load={load} update={update} />
      case 'tracker':
        if (account.backup) return <Backup store={account.store} done={() => setAccount({ ...account, backup: false })} />
        return <Tracker key={account.store.accountId} store={account.store}
          linkToOpen={link} consumeLink={() => setLink(undefined)} update={savingPassword ? undefined : update} />
      default:
        return <View style={[styles.page, { alignItems: 'center', justifyContent: 'center' }]}>
          <Mark size={87} />
          {account.page === 'unavailable' ? <>
            <Text style={styles.heading}>Can’t open Nitka</Text>
            <Text style={styles.body}>{account.error} Keep your app data until you’ve backed up your recovery secret.</Text>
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

function SignedOut({ busy, error, load, update }: {
  busy: boolean; error?: string; load: (request: ProfileRequest) => Promise<void>; update?: Update
}) {
  const [page, nav] = useNavigation<'welcome' | 'login' | 'signup' | Notice>(isConsent() ? 'login' : 'welcome')
  useEffect(() => {
    if (page === 'welcome' && !isConsent() && !busy && !error && update) applyUpdate(update)
  }, [page, busy, error, update])
  useEffect(() => nav.lock(busy), [nav, busy])
  if (page === 'login') return <Login handoff={isConsent() && <OpenOnPhone />} submit={secret => load({ type: 'login', secret })} back={() => {
    if (isConsent()) {
      closeConsent()
      nav.replace('welcome')
    } else nav.back()
  }} />
  if (page === 'terms' || page === 'privacy') return <NoticePage page={page} back={nav.back} />
  if (page === 'signup') return <Signup back={nav.back} busy={busy} error={error} show={nav.push}
    create={() => load({ type: 'create', notices: revision })} />
  return <Welcome busy={busy} create={() => nav.push('signup')} login={() => nav.push('login')} />
}

function applyUpdate(update: Update) {
  if (update === 'reload') window.location.reload()
  else update.postMessage('SKIP_WAITING')
}

function Tracker({ store, update, linkToOpen, consumeLink }: {
  store: ProfileStore; update?: Update; linkToOpen?: AppLink; consumeLink: () => void
}) {
  const desktop = useDesktop()
  const health = useHealthExports(store)
  const [record, setRecord] = useState(() => store.snapshot())
  const pending = useRef(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [{ tab, screen, exercise }, nav] = useNavigation<Route>({ tab: 'Plan' })
  const setTab = (next: Tab) => { if (next !== tab) nav.push({ tab: next }) }
  const setScreen = (screen: Screen) => nav.push({ tab, screen })
  const [notice, setNotice] = useState('')
  const [exportNotice, setExportNotice] = useState('')
  useEffect(() => {
    if (!exportNotice) return
    const timeout = setTimeout(() => setExportNotice(''), 5000)
    return () => clearTimeout(timeout)
  }, [exportNotice])
  const [date, select] = useState(() => ymd())
  const all = useMemo(() => entries(record), [record])
  const review = useMemo(() => Platform.OS === 'ios' && store.alertState && store.planEdits
    ? planReview(record.plans, store.planEdits(), store.connections, store.alertState) : [], [record, store])
  useLayoutEffect(() => {
    if (!linkToOpen) return
    if (linkToOpen.kind === 'reminder' && saving) return
    consumeLink()
    if (linkToOpen.kind === 'assistant') {
      if (!store.alertState?.installation || store.deleted) return
      store.requestSync?.()
      if (screen || exercise || saving || ongoingSessions(all).length) return
      if (tab !== 'Plan') nav.push({ tab: 'Plan' })
      nav.push({ tab: 'Plan', screen: { kind: 'changes', event: linkToOpen.event } })
      return
    }
    if (linkToOpen.kind === 'reminder') {
      if (linkToOpen.account !== store.accountId || store.deleted) return
      const result = reminderDestination(all, linkToOpen.target, linkToOpen.action)
      setNotice(result ? '' : 'This reminder is out of date. Check your current plan.')
      if (!result || result.action === 'plan') {
        select(ymd())
        nav.push({ tab: 'Plan' })
        return
      }
      const { entry, action } = result
      if (action === 'start') start(entry, true)
      else if (action === 'move') setScreen({ kind: 'move', activityId: entry.activity.id, date: entry.date })
      else if (action === 'preview') show(entry)
      else if (entry.session) {
        if (action === 'resume') saveSession(toggleTimer(entry.session))
        show(entry, 'live')
        if (action === 'finish') setScreen({ kind: 'live', page: 'finish', activityId: entry.activity.id, sessionId: entry.session.id })
      }
      return
    }
    if (linkToOpen.kind === 'approve') {
      const navigate = screen?.kind === 'approve' ? nav.replace : nav.push
      navigate({ tab, screen: linkToOpen })
    }
    if (linkToOpen.kind === 'exercise') {
      const item = byId(linkToOpen.id)
      const navigate = exercise ? nav.replace : nav.push
      if (item) navigate({ tab: 'Record', exercise: { name: item.name, exerciseId: item.id } })
    }
    if (linkToOpen.kind === 'workout') {
      const active = ongoingSessions(all).find(item => !linkToOpen.key || item.session.id === linkToOpen.key)
      if (active && linkToOpen.finish) {
        if (screen?.kind === 'live' && screen.sessionId === active.session.id && screen.page === 'finish') return
        show(active, 'live')
        if (running(active.session)) saveSession(toggleTimer(active.session))
        setScreen({ kind: 'live', page: 'finish', activityId: active.activity.id, sessionId: active.session.id })
      } else if (active) {
        if (linkToOpen.restDeadline) {
          const next = restAgain(active.activity, active.session, linkToOpen.restDeadline, Date.now())
          if (next) saveSession(next)
        }
        show(active, 'live')
      }
    }
  }, [linkToOpen, nav, all, tab, screen, exercise, consumeLink, saving, store])
  const [bells] = useState(() => feedback ? undefined : meditationBells())
  useLayoutEffect(() => bells?.sync(all), [bells, all])
  useLayoutEffect(() => () => bells?.sync([]), [bells])
  const root = !screen && !isConsent() && !store.deleted
  const ongoing = root ? ongoingSessions(all) : []
  const onPlan = root && tab === 'Plan'
  useEffect(() => {
    if (onPlan && !saving && !pending.current && !error && update) applyUpdate(update)
  }, [onPlan, saving, error, update])

  useEffect(() => {
    function refresh() {
      if (!pending.current) setRecord(store.snapshot())
    }
    const unsubscribe = store.subscribe(refresh)
    refresh()
    return unsubscribe
  }, [store])

  async function save(next: FitnessRecord, cue?: Cue | { pause: string }, guard?: (current: FitnessRecord) => boolean) {
    setRecord(next)
    pending.current++
    setSaving(true)
    try {
      await store.save(next, record, guard ?? (Platform.OS === 'ios' ? workoutGuard(record, next) : undefined))
      if (typeof cue === 'object') {
        void feedback?.pausedWorkout(store.accountId, cue.pause).catch(() => console.warn('Could not schedule pause reminder.'))
      } else if (cue) void feedback?.playCue(cue, false).catch(() => console.warn('Workout feedback unavailable.'))
      return true
    } catch {
      setError('Couldn’t save your last change. Check the record and try again.')
      return false
    } finally {
      if (!--pending.current) {
        setRecord(store.snapshot())
        setSaving(false)
      }
    }
  }

  const close = nav.back
  function showPage(screen?: Screen, mode?: 'replace' | 'finish') {
    if (mode === 'finish') return nav.finish(r => !r.screen)
    if (!screen) return close()
    if (mode === 'replace') nav.replace({ tab, screen })
    else nav.push({ tab, screen })
  }
  const connect = () => setScreen({ kind: 'connections' })
  async function logout() {
    if (pending.current || error) throw new Error('Check your latest changes are saved before logging out.')
    nav.lock(true)
    try { await store.logout() } finally { nav.lock(false) }
  }
  async function remove() {
    if (pending.current) throw new Error('Wait for your last change to save and try again.')
    nav.lock(true)
    try { await store.deleteAccount(revoke) } finally { nav.lock(false) }
  }
  function show(entry: Entry, kind: 'live' | 'preview' = 'preview') {
    if (kind === 'live' && entry.session) bells?.open(entry.activity, entry.session, entry.meditation?.seconds)
    const next = { kind, activityId: entry.activity.id, sessionId: entry.session?.id }
    if ((screen?.kind === 'preview' || screen?.kind === 'live') && kind === 'live') nav.replace({ tab, screen: next })
    else setScreen(next)
  }
  function start(entry: Entry, fromReminder = false) {
    const { activity, session } = entry
    const existing = entry.meditation?.latest ?? session
    const active: Session = existing?.status === 'in_progress' ? existing : {
      version: 1, id: id(), activity: activity.activity, plannedActivityId: activity.id,
      startedAt: timestamp(), status: 'in_progress',
    }
    if (active !== existing) save({ ...record, sessions: upsert(record.sessions, active) }, undefined,
      fromReminder ? unchangedPlan(record, activity) : undefined)
    select(active.startedAt!.slice(0, 10))
    show({ ...entry, session: active }, 'live')
  }
  function saveSession(session: Session, cue?: Cue | 'pause') {
    return save({ ...record, sessions: upsert(record.sessions, session) }, cue === 'pause' ? { pause: session.id } : cue)
  }
  const workout = screen?.kind === 'preview' || screen?.kind === 'live' ? screen : undefined
  const current = workout && all.find(entry => workout.sessionId
    ? entry.session?.id === workout.sessionId : entry.activity.id === workout.activityId)
  const link = exercise && current && workout.page !== 'add' && typeof workout.page !== 'object' ? (id?: string) => {
    const { session, activity } = current
    save(linkExercise(record, exercise, id, {
      sessionId: session?.id, activityId: session ? session.plannedActivityId : activity.id,
    }))
    nav.finish(route => !route.exercise)
  } : undefined

  function content() {
    if (store.deleted || (screen?.kind === 'settings' && screen.page === 'delete')) {
      return <DeleteAccount back={close} remove={remove} deleted={store.deleted} />
    }
    if (screen?.kind === 'settings' && (screen.page === 'terms' || screen.page === 'privacy')) {
      return <NoticePage page={screen.page} back={close} />
    }
    if (isConsent()) return <Connections store={store} onClose={() => {
      closeConsent()
      nav.replace({ tab: 'Plan' })
    }} />
    if (screen?.kind === 'approve') return <Connections store={store} onClose={close} nativeApproval={screen.request} />
    if (screen?.kind === 'logout') return <Logout back={close} logout={logout}
      backup={() => setScreen({ kind: 'backup' })} />
    if (screen?.kind === 'backup') return <Backup store={store} done={close} />
    if (screen?.kind === 'changes') return <PlanChanges review={review} store={store} event={screen.event}
      back={close} open={id => {
        const entry = planEntries(all).find(item => item.activity.id === id)
        if (entry) {
          select(entry.date)
          show(entry)
        }
      }} />
    if (screen?.kind === 'connections') return <Connections store={store} onClose={close}
      exploring={screen.explorer} explore={() => setScreen({ kind: 'connections', explorer: true })} />
    if (screen?.kind === 'move') {
      const item = all.find(e => !e.session && e.activity.id === screen.activityId && e.date === screen.date)
      if (!item) return <Unavailable back={close} />
      return <MoveWorkout activity={item.activity} entries={all} back={close} move={date => {
        const plans = schedule(record.plans, { ...item.activity, date })
        save({ ...record, plans }, undefined, unchangedPlan(record, item.activity, date))
        select(date)
        nav.finish(r => !r.screen && r.tab === 'Plan')
      }} />
    }
    if (screen?.kind === 'plan') {
      const initial = screen.activityId ? all.find(e => e.activity.id === screen.activityId && !e.session)?.activity : undefined
      if (screen.activityId && !initial) return <Unavailable back={close} />
      return <Planner date={screen.date} initial={initial} type={screen.type}
        choose={type => setScreen({ ...screen, type })} onBack={close} onSave={(item, count, interval) => {
          save({ ...record, plans: schedule(record.plans, item, count, interval) })
          select(item.date)
          nav.finish(r => !r.screen)
        }} />
    }
    if (screen?.kind === 'live' || screen?.kind === 'preview') {
      const finish = () => nav.finish(r => r.screen?.kind !== 'live')
      if (!current) return <Unavailable back={finish} />
      const { activity, session } = current
      function removeSession() {
        save({ ...record, sessions: record.sessions.filter(s => s.id !== session?.id) })
        finish()
      }
      const edit = ({ exercise, index, set }: SetEntry) => setScreen({ ...screen, editing: { exercise, index, id: set.id } })
      const editor = session && screen.editing && <SetEditor activity={activity} session={session} target={screen.editing}
        back={close} save={next => {
          saveSession(next)
          nav.finish(r => !r.screen || !('editing' in r.screen) || !r.screen.editing)
        }} />
      if (screen.kind === 'live' && session) return <><Live edit={edit} meditated={current.meditation?.seconds} activity={activity} session={session} record={record}
        complete={async (next, choice) => {
          const cue = completionCue(activity, session)
          if (cue === 'bell') bells?.complete(next.id)
          const saved = await saveSession(next, cue)
          if (!saved || !choice || !health) return
          await health.finish(next, choice)
          const result = health.receipts.get(next.id)
          if (result?.status === 'saved') setExportNotice('Saved to Apple Health')
          if (result?.status === 'cancelled') setExportNotice(result.reason)
          if (result?.status === 'skipped') setExportNotice('Saved in Nitka only. ' + result.reason)
        }}
        save={(next, cue) => {
          bells?.open(activity, next, current.meditation?.seconds)
          saveSession(next, cue)
        }} discard={removeSession} onClose={screen.page || screen.cancel ? finish : close} page={screen.page} cancel={screen.cancel}
        open={page => setScreen({ ...screen, page })} confirm={() => setScreen({ ...screen, cancel: true })}
        back={close} log={() => nav.finish(r => !r.screen || r.screen.kind === 'live' && !r.screen.page)} />{editor}</>
      return <><Preview editSet={edit} entry={current} onBack={close} edit={() => setScreen({ kind: 'plan', activityId: activity.id, date: activity.date })}
        start={() => start(current)}
        skip={() => {
          saveSession({version: 1, id: id(), activity: activity.activity, status: 'skipped', plannedActivityId: activity.id})
          close()
        }}
        undo={removeSession} />{editor}</>
    }
    if (tab === 'Record') return <RecordBook record={record} entries={all} save={save} open={show}
      page={screen?.kind === 'record' ? screen.page : undefined} navigate={(page, mode) => showPage(page && { kind: 'record', page }, mode)} />
    if (tab === 'Food') return <Food record={record} save={save} connect={connect} date={date} select={select}
      page={screen?.kind === 'food' ? screen.page : undefined}
      navigate={(page, mode) => showPage(page && { kind: 'food', page }, mode)} />
    if (tab === 'Settings') return <Settings record={record} store={store} connect={connect}
      page={screen?.kind === 'settings' ? screen.page : undefined}
      setPage={page => page ? setScreen({ kind: 'settings', page }) : close()}
      backup={() => setScreen({ kind: 'backup' })} logout={() => setScreen({ kind: 'logout' })} />
    return <Week record={record} entries={all} date={date} select={select}
      changes={review.length} review={() => setScreen({ kind: 'changes' })} add={value => {
      select(value)
      setScreen({ kind: 'plan', date: value })
    }}
      open={item => show(item, item.session?.status === 'in_progress' ? 'live' : 'preview')} connect={connect} />
  }

  return <View style={[styles.grow, desktop && { flexDirection: 'row' }]}>
    {desktop && root && <View accessibilityRole="navigation" style={{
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
      {!!(notice || (root && exportNotice)) && <Tap label="Dismiss notice"
        onPress={() => notice ? setNotice('') : setExportNotice('')} style={{ ...styles.row, padding: 14 }}>
        <Text style={[styles.detail, styles.grow]}>{notice || exportNotice}</Text><Icon name="x" />
      </Tap>}
      {!!error && <Tap onPress={() => setError('')} style={{ ...styles.row, padding: 14 }}>
        <Text style={[styles.hint, styles.grow]} accessibilityRole="alert">{error}</Text>
        <Icon name="x" />
      </Tap>}
      <Health.Provider value={{ health }}>
        {root && tab !== 'Settings' && health && <HealthBanner sessions={record.sessions} open={id => {
          const entry = all.find(item => item.session?.id === id)
          if (entry) show(entry)
        }} />}
        <ShowExercise.Provider value={exercise => nav.push({ tab, screen, exercise })}>
          {content()}
        </ShowExercise.Provider>
      </Health.Provider>
      {exercise && !store.deleted && <ExerciseDetails key={exercise.exerciseId ?? exercise.name} exercise={exercise} link={link} sessions={record.sessions} close={close} />}
      {ongoing.length > 0 && <SessionBanner sessions={ongoing} open={item => show(item, 'live')} />}
    </View>
    {!desktop && root && <View accessibilityRole="navigation" style={{ ...styles.row, gap: 0, borderTopColor: colors.line, borderTopWidth: 1 }}>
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

function Unavailable({ back }: { back: () => void }) {
  const desktop = useDesktop()
  return <View style={[styles.page, desktop && styles.desktopPage, desktop && { maxWidth: 580 }]}>
    <Text style={styles.body}>This session is no longer available.</Text>
    <Action title="Go back" onPress={back} />
  </View>
}
