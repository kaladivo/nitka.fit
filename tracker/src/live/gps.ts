type Fix = { timestamp: number; coords: Pick<GeolocationCoordinates, 'latitude' | 'longitude' | 'accuracy'> }
type GPS = {
  watchPosition: (read: (position: Fix) => void, fail: (error: { code: number }) => void, options: PositionOptions) => number
  clearWatch: (id: number) => void
}

export function watchDistance(geo: GPS | undefined, page: EventTarget & { hidden: boolean },
  addMetres: (metres: number) => void, hint: (message: string) => void, disable: () => void) {
  let last: Fix | undefined
  let stopped = false

  function unavailable() {
    stopped = true
    disable()
    hint('GPS unavailable. Enter your distance in Edit readings.')
  }
  if (!geo) return unavailable()

  function reset() {
    if (stopped) return
    last = undefined
    hint('Waiting for GPS…')
  }
  reset()
  page.addEventListener('visibilitychange', reset)
  const id = geo.watchPosition(position => {
    if (stopped || page.hidden) return
    const { latitude, longitude, accuracy } = position.coords
    if (last && position.timestamp <= last.timestamp) return
    if (accuracy > 35) return hint('Weak GPS signal. Waiting for a clearer reading.')
    hint('Tracking while this screen is visible. Only distance is saved.')
    if (last) {
      const dt = (position.timestamp - last.timestamp) / 1000
      const north = latitude - last.coords.latitude
      const east = (longitude - last.coords.longitude) * Math.cos(latitude * Math.PI / 180)
      const metres = Math.hypot(north, east) * 111195
      if (metres < Math.max(5, accuracy * 0.7) || metres / dt >= 25) return
      addMetres(metres)
    }
    last = position
  }, error => {
    if (stopped) return
    if (error.code === 1) return unavailable()
    last = undefined
    hint('GPS signal lost. Waiting for a clearer reading.')
  }, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 })
  return () => {
    stopped = true
    geo.clearWatch(id)
    page.removeEventListener('visibilitychange', reset)
  }
}
