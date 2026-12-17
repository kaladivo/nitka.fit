import type { ProfileStore } from '../../shared/types'

declare global {
  interface Window {
    loadNitka(): Promise<{ openProfile: (phrase?: string) => Promise<ProfileStore> }>
  }
}

export function startOffline() {
  if (!__DEV__ && 'serviceWorker' in navigator) {
    return navigator.serviceWorker.register('/sw.js')
  }
}
export async function open(phrase?: string) {
  const { openProfile } = await window.loadNitka()
  return openProfile(phrase)
}
export const isConsent = () => window.location.pathname === '/connect'
export const closeConsent = () => window.history.replaceState(null, '', '/')
