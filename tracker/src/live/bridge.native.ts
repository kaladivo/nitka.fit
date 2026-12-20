import { Alert, AppState, Platform } from 'react-native'
import { NativeModule, requireNativeModule } from 'expo'
import type { ProfileStore } from '../../../shared/types'
import { reminderSnapshot, type ReminderDevice } from '../reminders'
import type { Feedback } from './feedback'
import { activeWorkout, workoutCard } from './activity'
import { commitPending, keepCopy, type PendingWorkout } from './reconcile'

declare class WorkoutModule extends NativeModule<{ onWorkout(): void }> {
  exchange(account: string | null, session: string | null, input: string | null, ack: string | null): Promise<string | null>
  session(key: string): Promise<string | null>
  interrupt(revision: string, review: boolean): Promise<void>
}

export const native = Platform.OS === 'ios'
  ? requireNativeModule<WorkoutModule & Feedback & ReminderDevice>('NitkaWorkout') : undefined

const initialized = Promise.withResolvers<void>()
let queue = Promise.resolve()
let currentStore: ProfileStore | undefined
export async function resolveReminder(token: string) {
  await initialized.promise
  const store = currentStore
  if (!store || !native) return
  await store.refreshWorkout?.()
  await flush?.()
  if (store !== currentStore || store.deleted) return
  return { account: store.accountId, target: await native.reminderTarget(store.accountId, token) }
}

let flush: (() => Promise<void>) | undefined
export async function workoutDestination(key: string) {
  if (!native) return
  await initialized.promise
  if (!flush) return
  await flush()
  return native.session(key)
}

export async function watchActivity(store: ProfileStore | null) {
  if (!native) return
  const bridge = native
  const clear = async () => {
    await Promise.all([
      bridge.syncReminders(null, '{"days":[],"ongoing":[]}').catch(failed),
      bridge.exchange(null, null, null, null).catch(failed),
    ])
  }
  if (!store) {
    queue = queue.then(clear)
    await queue
    initialized.resolve()
    return
  }
  const profile = store
  let stopped = false
  let review = false

  async function exchange(ack: string | null = null) {
    if (stopped) return
    if (profile.deleted) { await clear(); return }
    if (review) return syncReminders()
    const current = activeWorkout(profile.snapshot())
    const input = current ? JSON.stringify({ current: JSON.stringify(current), card: workoutCard(current, Date.now()) }) : null
    const raw = await bridge.exchange(profile.accountId, current?.session.id ?? null, input, ack)
    if (!raw) return syncReminders()
    const pending: PendingWorkout = JSON.parse(raw)
    const { revision } = pending
    try {
      if (!stopped) await profile.refreshWorkout?.()
      if (stopped) return await bridge.interrupt(revision, false)
      if (profile.deleted) { await clear(); return }
      if (await commitPending(profile, pending) === 'saved') return await exchange(revision)
      await bridge.interrupt(revision, true)
      await syncReminders()
      if (stopped || AppState.currentState !== 'active') return
      review = true
      Alert.alert('Workout changed', 'The synced workout changed while you used the Live Activity. Keep the phone’s version as a separate completed workout?', [
        { text: 'Use synced version', style: 'destructive', onPress: () => resolve(false) },
        { text: 'Keep both', onPress: () => resolve(true) },
      ])
    } catch (error) {
      await bridge.interrupt(revision, false)
      throw error
    }

    function resolve(copy: boolean) {
      review = false
      if (stopped) return
      queue = queue.then(async () => {
        const latest = profile.snapshot()
        if (copy) await profile.save(keepCopy(latest, pending), latest)
        await exchange(revision)
      }).catch(async () => {
        await bridge.interrupt(revision, false).catch(failed)
        failed()
      })
    }
  }

  async function syncReminders() {
    if (!stopped && !profile.deleted) await bridge.syncReminders(profile.accountId, JSON.stringify(reminderSnapshot(profile.snapshot())))
  }
  function failed() {
    console.warn('Unable to update the Live Activity or reminders. Pending changes will be retried on resume.')
  }
  function publish() {
    queue = queue.then(() => exchange()).catch(failed)
    return queue
  }
  currentStore = store
  flush = publish
  const changes = profile.subscribe(() => { if (AppState.currentState !== 'background') void publish() })
  const intent = bridge.addListener('onWorkout', () => { if (AppState.currentState === 'active') void publish() })
  const state = AppState.addEventListener('change', value => { if (value === 'active') void publish() })
  const logout = profile.onLogout(() => {
    stopped = true
    queue = queue.then(clear)
  })
  await publish()
  initialized.resolve()
  return () => {
    stopped = true
    if (flush === publish) {
      currentStore = undefined
      flush = undefined
    }
    changes()
    logout()
    intent.remove()
    state.remove()
  }
}
