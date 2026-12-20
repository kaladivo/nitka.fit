import {
  addNotificationResponseReceivedListener, clearLastNotificationResponse, getLastNotificationResponse,
  setNotificationCategoryAsync, type NotificationResponse,
} from 'expo-notifications'
import { AppState, Linking } from 'react-native'
import { createEvoluDeps, createRun, loadDeviceSecret } from '@evolu/react-native'
import { setStringAsync } from 'expo-clipboard'
import type { ProfileRequest } from '../../shared/types'
import { appName, open as openStore } from '../../sync/profile'
import { appLink, type AppLink } from './links'
import { watchWorkout, workoutDestination } from './workout.native'

export { native as feedback } from './live/bridge.native'

const run = createRun(createEvoluDeps())

export async function open(request?: ProfileRequest) {
  const result = await run(loadDeviceSecret(appName))
  if (!result.ok) throw new Error(result.error.type === 'DeviceSecretStorageUnavailable'
    ? 'Unlock your iPhone and try again.' : 'Can’t read Keychain. Restart your iPhone and try again.')
  const store = await openStore(run, { type: 'DeviceSecret', secret: result.value }, request)
  const stop = await watchWorkout(store)
  if (!store) return null
  const listener = AppState.addEventListener('change', state => {
    if (state === 'active') store.requestSync?.()
  })
  const close = store.close
  store.close = () => {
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
  function notification(response: NotificationResponse) {
    const { identifier, content } = response.notification.request
    const { workout, deadline } = content.data ?? {}
    if (identifier !== 'nitka.timer' || typeof workout !== 'string') return
    clearLastNotificationResponse()
    const extend = response.actionIdentifier === 'nitka.again' && typeof deadline === 'number'
    handle({ kind: 'workout', key: workout, restDeadline: extend ? deadline : undefined })
  }
  void setNotificationCategoryAsync('nitka.rest', [{
    identifier: 'nitka.again', buttonTitle: 'Rest 15 s more',
    options: { opensAppToForeground: true, isAuthenticationRequired: true },
  }]).catch(() => console.warn('Unable to register the rest action.'))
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
