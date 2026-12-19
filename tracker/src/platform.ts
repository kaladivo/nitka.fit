import type { ProfileRequest, ProfileStore } from '../../shared/types'
import { watchUpdates, type Update } from './updates'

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
