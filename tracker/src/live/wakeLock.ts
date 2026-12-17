type Lock = Pick<WakeLockSentinel, 'release'>
type Screen = { request(type: 'screen'): Promise<Lock> }

export function keepScreenAwake(wake: Screen | undefined, page: EventTarget & { hidden: boolean }) {
  if (!wake) return
  let request: Promise<Lock | undefined> | undefined

  function release() {
    // The browser can grant a pending request after the timer has closed.
    request?.then(lock => lock?.release()).catch(() => {})
    request = undefined
  }
  const refresh = () => {
    if (page.hidden) return release()
    request ??= wake.request('screen').catch(() => undefined)
  }
  page.addEventListener('visibilitychange', refresh)
  refresh()
  return () => {
    page.removeEventListener('visibilitychange', refresh)
    release()
  }
}
