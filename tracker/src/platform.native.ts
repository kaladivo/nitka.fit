import {
  addNotificationResponseReceivedListener, clearLastNotificationResponse, getLastNotificationResponse,
  type NotificationResponse,
} from 'expo-notifications'
import { requireNativeModule } from 'expo'
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake'
import type { HealthDevice } from './health'
import { AppState, Linking, Platform } from 'react-native'
import { createEvoluDeps, createRun, loadDeviceSecret } from '@evolu/react-native'
import { setStringAsync } from 'expo-clipboard'
import type { ProfileRequest } from '../../shared/types'
import { appName, open as openStore } from '../../sync/profile'
import { appLink, type AppLink } from './links'
import { native, resolveReminder } from './live/bridge.native'
import { watchWorkout, workoutDestination } from './workout.native'
import { watchAlerts } from './alerts.native'

export const feedback = native

export const healthDevice = Platform.OS === 'ios' ? requireNativeModule<HealthDevice>('NitkaHealth') : undefined

const run = createRun(createEvoluDeps())

export async function open(request?: ProfileRequest) {
  const result = await run(loadDeviceSecret(appName))
  if (!result.ok) throw new Error(result.error.type === 'DeviceSecretStorageUnavailable'
    ? 'Unlock your iPhone and try again.' : 'Can’t read Keychain. Restart your iPhone and try again.')
  const store = await openStore(run, { type: 'DeviceSecret', secret: result.value }, request)
  if (!store || request) {
    try { healthDevice?.persist(null) } catch { console.warn('Could not reset Apple Health preferences.') }
  }
  const stop = await watchWorkout(store)
  if (!store) return null
  const stopAlerts = watchAlerts(store)
  const listener = AppState.addEventListener('change', state => {
    if (state === 'active') store.requestSync?.()
  })
  const close = store.close
  store.close = () => {
    stopAlerts()
    stop?.()
    listener.remove()
    return close()
  }
  return store
}

export function watchLinks(receive: (link: AppLink) => void) {
  let initial = true
  function handle(link?: AppLink) {
    initial = false
    if (link?.kind === 'workout' && link.key) {
      void workoutDestination(link.key).then(key => {
        if (key) receive({ ...link, key })
      }).catch(() => console.warn('Could not open the workout.'))
    } else if (link) receive(link)
  }
  let lastToken: string | undefined
  function notification(response: NotificationResponse) {
    const { identifier, content } = response.notification.request
    if (content.data?.kind === 'assistant' && typeof content.data.event === 'string') {
      clearLastNotificationResponse()
      if (lastToken === content.data.event) return
      lastToken = content.data.event
      handle({ kind: 'assistant', event: content.data.event })
      return
    }
    const { workout, deadline, token } = content.data ?? {}
    if (identifier === 'nitka.reminder.' + token && typeof token === 'string') {
      clearLastNotificationResponse()
      if (token === lastToken) return
      lastToken = token
      void resolveReminder(token).then(result => {
        if (result && lastToken === token) handle({ kind: 'reminder', action: response.actionIdentifier, ...result })
      }).catch(() => console.warn('Could not open the reminder.'))
      return
    }
    if (identifier !== 'nitka.timer' || typeof workout !== 'string') return
    clearLastNotificationResponse()
    const extend = response.actionIdentifier === 'nitka.again' && typeof deadline === 'number'
    handle({ kind: 'workout', key: workout, restDeadline: extend ? deadline : undefined })
  }
  const responses = addNotificationResponseReceivedListener(notification)
  const last = getLastNotificationResponse()
  if (last) notification(last)
  const listener = Linking.addEventListener('url', event => handle(appLink(event.url)))
  void Linking.getInitialURL().then(url => {
    if (initial && url) handle(appLink(url))
  })
  return () => {
    initial = false
    responses.remove()
    listener.remove()
  }
}

export const isConsent = () => false
export const closeConsent = () => {}
export const startOffline = () => undefined
export async function copyText(text: string) {
  const ios = { localOnly: true, expiresAt: new Date(Date.now() + 120_000) }
  if (!await setStringAsync(text, { ios })) throw new Error('Clipboard unavailable')
}

export function stayAwake() {
  void activateKeepAwakeAsync('food').catch(() => console.warn('Could not keep the screen on.'))
  return () => { void deactivateKeepAwake('food').catch(() => {}) }
}
export const chime = () => ({
  ring: () => { void native?.playCue('rest', false).catch(() => console.warn('Timer sound unavailable.')) },
  stop: () => {},
})
