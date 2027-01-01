import type { HealthDevice } from './health'
import type { ProfileRequest, ProfileStore } from '../../shared/types'
import type { ReminderDevice } from './reminders'
import type { Feedback } from './live/feedback'
import type { AppLink } from './links'
import { prepareBell } from './live/bell'
import { keepScreenAwake } from './live/wakeLock'
import { watchUpdates, type Update } from './updates'

export const healthDevice: HealthDevice | undefined = undefined
export const feedback: Feedback & ReminderDevice | undefined = undefined

export type ProfileDeletion = {
  accountId: string
  signedIn: boolean
  remove: ProfileStore['deleteAccount']
}

declare global {
  interface Window {
    loadNitka(): Promise<{
      openProfile: (request?: ProfileRequest) => Promise<ProfileStore | null>
      prepareDeletion: (secret?: string) => Promise<ProfileDeletion | null>
    }>
  }
}

export function startOffline(ready: (update: Update) => void, failed: () => void) {
  if (!__DEV__ && 'serviceWorker' in navigator) {
    return watchUpdates(navigator.serviceWorker, document, window, ready, failed)
  }
}
export async function open(request?: ProfileRequest) {
  const { openProfile } = await window.loadNitka().catch(() => {
    throw new Error('Couldn’t open Nitka. Reconnect and try again.')
  })
  return openProfile(request)
}

export const isConsent = () => ['/approve', '/connect'].includes(window.location.pathname)
export const closeConsent = () => window.history.replaceState(null, '', '/')

export function takeExerciseLink({ location, history }: {
  location: Pick<Location, 'href'>; history: Pick<History, 'state' | 'replaceState'>
}) {
  const url = new URL(location.href)
  const id = url.searchParams.get('exercise')
  if (url.pathname !== '/' || id === null) return null
  url.searchParams.delete('exercise')
  history.replaceState(history.state, '', url)
  return id
}

export function watchLinks(receive: (link: AppLink) => void) {
  const id = takeExerciseLink(window)
  if (id) receive({ kind: 'exercise', id })
  return () => {}
}

export const copyText = (text: string) => navigator.clipboard.writeText(text)

export const stayAwake = () => keepScreenAwake(navigator.wakeLock, document)
export function chime() {
  const bell = prepareBell()
  return { ring: () => bell?.ring(), stop: () => bell?.close() }
}
