import Constants from 'expo-constants'
import {
  addPushTokenListener, getExpoPushTokenAsync, getPermissionsAsync, requestPermissionsAsync,
  setAutoServerRegistrationEnabledAsync, type DevicePushToken,
} from 'expo-notifications'
import { AppState, Platform } from 'react-native'
import type { ProfileStore } from '../../shared/types'
import { LinkingError, registerAlerts } from './connections/api'

const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId
export const pushConfigured = Platform.OS === 'ios' && !!projectId

export function watchAlerts(store: ProfileStore) {
  if (Platform.OS !== 'ios') return () => {}
  let closed = false
  let queue = Promise.resolve()
  let retry: ReturnType<typeof setTimeout> | undefined
  let token: string | undefined
  let lastRefresh = 0
  function enqueue(task: () => Promise<void>) {
    const next = queue.then(() => closed ? undefined : task())
    queue = next.catch(() => {})
    return next
  }

  async function disable() {
    const state = store.alertState
    const installation = state?.installation ?? state?.pendingRemoval
    if (!installation || !store.saveAlerts) return
    try {
      await registerAlerts(installation, null, [])
      await store.saveAlerts({ installation: undefined, pendingRemoval: undefined })
    } catch {
      throw new Error('Couldn’t turn off assistant alerts. Reconnect and try again.')
    }
    clearTimeout(retry)
    token = undefined
    await setAutoServerRegistrationEnabledAsync(false).catch(() => {})
  }

  async function register(installation: string, devicePushToken?: DevicePushToken) {
    if (!token || devicePushToken) token = (await getExpoPushTokenAsync({ projectId, devicePushToken })).data
    const result = await registerAlerts(installation, token, store.connections)
    lastRefresh = Date.now()
    if (result.pending) schedule(5000)
    return result.enabled
  }

  async function enable() {
    if (!pushConfigured || !store.saveAlerts || !store.alertState || store.deleted) return
    if (store.alertState.installation) return
    const permission = await requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true } })
    if (!permission.granted) return
    if (store.alertState.pendingRemoval) await disable()
    const installation = crypto.randomUUID()
    try {
      token = (await getExpoPushTokenAsync({ projectId })).data
      // Keep the unsubscribe key if the server accepts a registration but its response is lost.
      await store.saveAlerts({ pendingRemoval: installation })
      if (!await register(installation)) throw new LinkingError('Connect an active assistant and try again.')
      await store.saveAlerts({ installation, pendingRemoval: undefined })
    } catch (error) {
      if (error instanceof LinkingError) {
        await store.saveAlerts({ pendingRemoval: undefined })
        throw error
      }
      if (store.alertState.pendingRemoval) await disable().catch(() => schedule(60_000))
      throw new Error('Couldn’t enable alerts. Check your connection and make sure an assistant is active.')
    } finally {
      if (!store.alertState.installation) {
        token = undefined
        await setAutoServerRegistrationEnabledAsync(false).catch(() => {})
      }
    }
  }

  function schedule(delay: number) {
    clearTimeout(retry)
    retry = setTimeout(() => refresh(), delay)
  }
  function refresh(devicePushToken?: DevicePushToken) {
    if (store.deleted || closed || !store.alertState) return
    if (!store.alertState.pendingRemoval && (!pushConfigured || !store.alertState.installation)) return
    void enqueue(async () => {
      if (store.alertState?.pendingRemoval) return disable()
      const installation = store.alertState?.installation
      if (!installation || store.deleted) return
      if (!(await getPermissionsAsync()).granted) return disable()
      if (!store.connections.length) return disable()
      await register(installation, devicePushToken)
    }).catch(() => {
      if (!closed && AppState.currentState === 'active') schedule(60_000)
    })
  }
  store.toggleAlerts = enabled => enqueue(enabled ? enable : disable)
  const logout = store.logout
  store.logout = async () => {
    await enqueue(disable)
    return logout()
  }
  const linkIds = () => store.connections.map(link => link.id).join(',')
  let ids = linkIds()
  const stop = store.subscribe(() => {
    const next = linkIds()
    if (ids !== next) {
      ids = next
      refresh()
    }
  })
  const listener = AppState.addEventListener('change', state => {
    if (state === 'active' && Date.now() - lastRefresh > 60_000) refresh()
  })
  const tokens = addPushTokenListener(deviceToken => refresh(deviceToken))
  refresh()
  return () => {
    closed = true
    clearTimeout(retry)
    delete store.toggleAlerts
    listener.remove()
    tokens.remove()
    stop()
  }
}
