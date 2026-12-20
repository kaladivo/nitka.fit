import { Alert, AppState, Platform } from 'react-native'
import { NativeModule, requireNativeModule } from 'expo'
import type { ProfileStore } from '../../../shared/types'
import type { Feedback } from './feedback'
import { activeWorkout, workoutCard } from './activity'
import { commitPending, keepCopy, type PendingWorkout } from './reconcile'

declare class WorkoutModule extends NativeModule<{ onWorkout(): void }> {
  exchange(account: string | null, session: string | null, input: string | null, ack: string | null): Promise<string | null>
  session(key: string): Promise<string | null>
  interrupt(revision: string, review: boolean): Promise<void>
}

export const native = Platform.OS === 'ios'
  ? requireNativeModule<WorkoutModule & Feedback>('NitkaWorkout') : undefined

const initialized = Promise.withResolvers<void>()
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
  const clear = () => bridge.exchange(null, null, null, null)
  if (!store) {
    await clear().catch(failed)
    initialized.resolve()
    return
  }
  const profile = store
  let stopped = false
  let review = false
  let queue = Promise.resolve()

  async function exchange(ack: string | null = null) {
    if (stopped || review) return
    if (profile.deleted) { await clear(); return }
    const current = activeWorkout(profile.snapshot())
    const input = current ? JSON.stringify({ current: JSON.stringify(current), card: workoutCard(current, Date.now()) }) : null
    const raw = await bridge.exchange(profile.accountId, current?.session.id ?? null, input, ack)
    if (!raw) return
    const pending: PendingWorkout = JSON.parse(raw)
    const { revision } = pending
    try {
      if (!stopped) await profile.refreshWorkout?.()
      if (stopped) return await bridge.interrupt(revision, false)
      if (profile.deleted) { await clear(); return }
      if (await commitPending(profile, pending) === 'saved') return await exchange(revision)
      await bridge.interrupt(revision, true)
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

  function failed() {
    console.warn('Unable to reconcile the Live Activity. Pending changes will be retried on resume.')
  }
  function publish() {
    queue = queue.then(() => exchange()).catch(failed)
    return queue
  }
  flush = publish
  const changes = profile.subscribe(() => { if (AppState.currentState !== 'background') void publish() })
  const intent = bridge.addListener('onWorkout', () => { if (AppState.currentState === 'active') void publish() })
  const state = AppState.addEventListener('change', value => { if (value === 'active') void publish() })
  const logout = profile.onLogout(() => {
    stopped = true
    queue = queue.then(clear).then(() => {}).catch(failed)
  })
  await publish()
  initialized.resolve()
  return () => {
    stopped = true
    if (flush === publish) flush = undefined
    changes()
    logout()
    intent.remove()
    state.remove()
  }
}
