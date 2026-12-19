import { AppState, Linking } from 'react-native'
import { createEvoluDeps, createRun, loadDeviceSecret } from '@evolu/react-native'
import { setStringAsync } from 'expo-clipboard'
import type { ProfileRequest } from '../../shared/types'
import { appName, open as openStore } from '../../sync/profile'
import { appLink, type AppLink } from './links'
import { watchWorkout, workoutDestination } from './workout.native'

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
  function handle(url: string) {
    initial = false
    const link = appLink(url)
    if (link?.kind === 'workout' && link.key) {
      void workoutDestination(link.key).then(key => {
        if (key) receive({ ...link, key })
      }).catch(() => console.warn('Could not open the workout from the Live Activity.'))
    } else if (link) receive(link)
  }
  const listener = Linking.addEventListener('url', event => handle(event.url))
  void Linking.getInitialURL().then(url => {
    if (initial && url) handle(url)
  })
  return () => {
    initial = false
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
