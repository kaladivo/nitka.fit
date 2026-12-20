import type { FitnessRecord, ProfileStore } from '../../shared/types'
import type { ReminderDevice } from './reminders'

export default function Reminders(_: { device: ReminderDevice; record: FitnessRecord; store: ProfileStore; back: () => void }) {
  return null
}
