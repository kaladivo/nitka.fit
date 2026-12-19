import { Directory, File, Paths } from 'expo-file-system'
import type { ProfileStore } from '../../shared/types'
import { workoutSnapshot } from './workoutSnapshot'

export function watchWorkout(store: ProfileStore | null) {
  const group = Paths.appleSharedContainers['group.fit.nitka.tracker']
  if (!group) return
  const directory = new Directory(group, 'Library', 'Caches')
  const file = new File(directory, 'workout.json')
  function publish(current: ProfileStore | null) {
    try {
      const snapshot = current && !current.deleted && workoutSnapshot(current.snapshot())
      if (!snapshot) {
        if (file.exists) file.delete()
        return
      }
      directory.create({ intermediates: true, idempotent: true })
      const temp = new File(directory, 'workout.tmp')
      temp.writeSync(JSON.stringify(snapshot))
      temp.moveSync(file, { overwrite: true })
    } catch {
      console.warn('Unable to update the workout extension.')
    }
  }
  publish(store)
  if (!store) return
  const stop = store.subscribe(() => publish(store))
  const removed = store.onLogout(() => {
    stop()
    publish(null)
  })
  return () => {
    stop()
    removed()
  }
}
