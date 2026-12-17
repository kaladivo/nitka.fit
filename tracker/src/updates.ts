import type { Session } from '../../shared/types'

type Worker = EventTarget & { postMessage(message: string): void }
type Registration = EventTarget & {
  waiting: Worker | null
  installing: Worker | null
  update(): Promise<unknown>
}
type Workers = EventTarget & {
  controller: Worker | null
  register(path: string, options: RegistrationOptions): Promise<Registration>
  getRegistration(): Promise<Registration | undefined>
}

export type Update = Worker | 'reload'

export function updateAction(update: Update | undefined, sessions: Pick<Session, 'status'>[], idle: boolean) {
  if (!update) return
  if (sessions.some(session => session.status === 'in_progress')) return 'defer'
  if (idle) return update
}

export function watchUpdates(workers: Workers, page: EventTarget & { hidden: boolean }, browser: EventTarget,
  ready: (update: Update) => void, failed: () => void) {
  const events = new AbortController()
  const { signal } = events
  let timer: ReturnType<typeof setInterval> | undefined
  let controller = workers.controller
  workers.addEventListener('controllerchange', () => {
    // The first install claims the existing page without changing its code.
    if (controller && workers.controller && controller !== workers.controller) ready('reload')
    controller = workers.controller
  }, { signal })

  workers.register('/sw.js', { updateViaCache: 'none' }).catch(() =>
    workers.controller ? workers.getRegistration() : undefined
  ).then(result => {
    if (signal.aborted) return
    if (!result) return failed()
    const registration = result
    function inspect() {
      if (registration.waiting && workers.controller) ready(registration.waiting)
    }
    function watchInstall() {
      registration.installing?.addEventListener('statechange', inspect, { signal })
      inspect()
    }
    registration.addEventListener('updatefound', watchInstall, { signal })
    watchInstall()

    let checking = false
    async function check() {
      if (page.hidden || checking) return
      checking = true
      try {
        await registration.update()
      } catch {
        // Keep the installed version usable offline and retry when connectivity returns.
      } finally {
        checking = false
      }
    }
    browser.addEventListener('online', check, { signal })
    browser.addEventListener('focus', check, { signal })
    page.addEventListener('visibilitychange', check, { signal })
    timer = setInterval(check, 30 * 60 * 1000)
    check()
  }).catch(() => { if (!signal.aborted) failed() })
  return () => {
    events.abort()
    clearInterval(timer)
  }
}
