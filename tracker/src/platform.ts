import type { ProfileStore } from '../../shared/types'
import { watchUpdates, type Update } from './updates'

declare global {
  interface Window {
    loadNitka(): Promise<{ openProfile: (phrase?: string) => Promise<ProfileStore> }>
  }
}

export function startOffline(ready: (update: Update) => void, failed: () => void) {
  if (!__DEV__ && 'serviceWorker' in navigator) {
    return watchUpdates(navigator.serviceWorker, document, window, ready, failed)
  }
}
export async function open(phrase?: string) {
  const { openProfile } = await window.loadNitka()
  return openProfile(phrase)
}
export const isConsent = () => window.location.pathname === '/connect'
export const closeConsent = () => window.history.replaceState(null, '', '/')
