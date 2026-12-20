import type { ProfileStore, Session } from '../../shared/types'

export type Access = { available: boolean; workouts: boolean; distance: boolean; mindful: boolean }
export interface HealthDevice {
  access(): Access
  request(): Promise<void>
  load(): string | null
  persist(json: string | null): void
  save(key: string, entry: string): Promise<void>
}

export const activities = {
  strength: 'Traditional strength training', running: 'Running', walking: 'Walking', meditation: 'Mindful Minutes',
}
export type Entry = { activity: keyof typeof activities; start: number; end: number; km?: number }
export type Choice = { entry: Entry } | { reason: string }
type Receipt = { status: 'saved' | 'pending'; entry: Entry } | { status: 'skipped' | 'cancelled'; reason: string }
type Local = { account: string; connected: boolean; receipts: [string, Receipt][] }
const cancelled: Receipt = { status: 'cancelled', reason: 'Export cancelled. Check Apple Health for any earlier copy.' }

function activityType(name: string) {
  switch (name.trim().toLowerCase()) {
    case 'gym': case 'lifting': case 'strength': return 'strength'
    case 'run': case 'running': return 'running'
    case 'walk': case 'walking': return 'walking'
    case 'meditate': case 'meditation': return 'meditation'
  }
}

export function preview(session: Session, access: Access, now = Date.now()): Choice {
  const activity = activityType(session.activity)
  if (!activity) return { reason: 'This activity isn’t supported by Nitka’s Apple Health export.' }
  if (!access.available) return { reason: 'Apple Health is unavailable.' }
  if (activity === 'meditation' ? !access.mindful : !access.workouts) {
    return { reason: (activity === 'meditation' ? 'Mindful Minutes is' : 'Workouts are') + ' off in Apple Health.' }
  }
  const start = Date.parse(session.startedAt ?? '')
  const duration = session.durationSeconds ?? 0
  if (!Number.isSafeInteger(duration) || duration <= 0) return { reason: 'Apple Health needs a duration above zero.' }
  const end = start + duration * 1000
  if (!Number.isFinite(start) || end > now) return { reason: 'Check the start time and duration. The session must end by now.' }
  const km = session.distanceKm
  const include = (activity === 'running' || activity === 'walking') && access.distance
    && km !== undefined && km > 0 && Number.isFinite(km * 1000)
  return { entry: { activity, start, end, km: include ? km : undefined } }
}

function matches(session: Session, entry: Entry, access: Access) {
  if (session.status !== 'completed') return false
  const current = preview(session, { ...access, distance: access.distance && entry.km !== undefined })
  return 'entry' in current && JSON.stringify(current.entry) === JSON.stringify(entry)
}

export class HealthExports {
  connected = false
  access: Access
  receipts = new Map<string, Receipt>()
  saving = new Set<string>()
  error = ''
  private active = true
  private loaded = false

  constructor(private device: HealthDevice, private store: Pick<ProfileStore, 'accountId' | 'snapshot' | 'deleted'>,
    private changed: () => void) {
    this.access = device.access()
    this.load()
  }

  private load() {
    try {
      const json = this.device.load()
      if (json) {
        const local: Local = JSON.parse(json)
        if (local.account === this.store.accountId) {
          this.receipts = new Map(local.receipts)
          this.connected = local.connected
        } else this.device.persist(null)
      }
      this.loaded = true
      this.error = ''
    } catch {
      this.error = 'Couldn’t load Apple Health settings. Unlock your iPhone and reopen Nitka.'
    }
  }

  private persist(connected = this.connected, receipts = this.receipts) {
    if (!this.loaded || !this.active) return false
    try {
      this.device.persist(JSON.stringify({
        account: this.store.accountId, connected, receipts: [...receipts],
      } satisfies Local))
      this.connected = connected
      this.receipts = receipts
      this.error = ''
      return true
    } catch {
      this.error = 'Couldn’t save Apple Health changes on this iPhone. Unlock your phone and try again.'
      return false
    } finally { this.changed() }
  }

  async connect() {
    this.access = this.device.access()
    if (!this.active || this.store.deleted || !this.access.available) return
    if (!this.loaded) this.load()
    if (!this.loaded) return
    this.error = ''
    this.changed()
    try {
      await this.device.request()
      if (!this.active || this.store.deleted) return
      this.access = this.device.access()
      this.persist(true)
    } catch {
      this.error = 'Couldn’t request access. Check Apple Health permissions.'
      this.changed()
    }
  }

  disconnect() {
    const next = new Map(this.receipts)
    for (const [id, item] of next) if (item.status === 'pending') next.set(id, cancelled)
    this.persist(false, next)
  }

  clear() {
    this.active = this.connected = false
    this.receipts.clear()
    this.error = ''
    try { this.device.persist(null) }
    catch { console.warn('Could not clear Apple Health preferences.') }
    this.changed()
  }

  refresh() {
    if (!this.active) return
    if (!this.loaded) this.load()
    this.access = this.device.access()
    let sessions: Session[] | undefined
    let dirty = false
    for (const [id, item] of this.receipts) {
      if (item.status !== 'pending' || this.saving.has(id)) continue
      sessions ??= this.store.snapshot().sessions
      const session = sessions.find(s => s.id === id)
      if (!session || !matches(session, item.entry, this.access)) {
        this.receipts.set(id, cancelled)
        dirty = true
      }
    }
    if (dirty) this.persist()
    else this.changed()
  }

  async finish(session: Session, choice: Choice) {
    if (!this.connected || !this.active || this.store.deleted || this.receipts.has(session.id) || session.status !== 'completed') return
    if ('reason' in choice) {
      this.receipts.set(session.id, { status: 'skipped', reason: choice.reason })
      this.persist()
      return
    }
    this.receipts.set(session.id, { status: 'pending', entry: choice.entry })
    await this.retry(session.id)
  }

  async retry(id: string) {
    const item = this.receipts.get(id)
    if (!this.active || !this.connected || this.store.deleted || item?.status !== 'pending' || this.saving.has(id)) return
    const session = this.store.snapshot().sessions.find(s => s.id === id)
    this.access = this.device.access()
    if (!session || !matches(session, item.entry, this.access)) {
      this.receipts.set(id, cancelled)
      this.persist()
      return
    }
    this.saving.add(id)
    try {
      if (!this.persist()) return
      await this.device.save(JSON.stringify([this.store.accountId, id]), JSON.stringify(item.entry))
      if (this.active && this.receipts.get(id) === item) {
        this.persist(true, new Map(this.receipts).set(id, { status: 'saved', entry: item.entry }))
      }
    } catch {
      // The persisted attempt remains available for a manual retry.
    } finally {
      this.saving.delete(id)
      this.refresh()
    }
  }
}
