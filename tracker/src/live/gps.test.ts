import { expect, test } from 'bun:test'
import { watchDistance } from './gps'

function tracker() {
  const page = Object.assign(new EventTarget(), { hidden: false })
  const distances: number[] = []
  const hints: string[] = []
  let disabled = false
  let cleared: number | undefined
  let fix: (seconds: number, metres: number) => void
  let fail: (code: number) => void
  const stop = watchDistance({
    watchPosition(read, error) {
      fix = (seconds, metres) => read({
        timestamp: seconds * 1000, coords: { latitude: metres / 111195, longitude: 0, accuracy: 3 },
      })
      fail = code => error({ code })
      return 42
    },
    clearWatch(id) { cleared = id },
  }, page, metres => distances.push(Math.round(metres)), message => hints.push(message), () => { disabled = true })
  return {
    fix: fix!, fail: fail!, stop: stop!, distances, hints,
    get disabled() { return disabled },
    get cleared() { return cleared },
    hide(hidden: boolean) {
      page.hidden = hidden
      page.dispatchEvent(new Event('visibilitychange'))
    },
  }
}

test('unavailable positions and timeouts reset the baseline without ending the watch', () => {
  for (const code of [2, 3]) {
    const gps = tracker()
    gps.fix(1, 0)
    gps.fail(code)
    expect(gps.hints.at(-1)).toContain('Waiting')
    expect(gps.disabled).toBe(false)
    expect(gps.cleared).toBeUndefined()
    gps.fix(12, 100)
    gps.fix(15, 110)
    expect(gps.distances).toEqual([10])
    gps.stop()
  }
})

test('old, simultaneous and implausibly fast fixes never become the baseline', () => {
  const gps = tracker()
  gps.fix(10, 0)
  gps.fix(9, 18)
  gps.fix(10, 20)
  gps.fix(11, 25)
  gps.fix(12, 100)
  gps.fix(14, 12)
  expect(gps.distances).toEqual([12])
  gps.stop()
})

test('hidden and stopped watches cannot add distance or react to late errors', () => {
  const gps = tracker()
  gps.fix(1, 0)
  gps.hide(true)
  gps.fix(3, 10)
  gps.hide(false)
  gps.fix(6, 25)
  gps.stop()
  expect(gps.cleared).toBe(42)
  const count = gps.hints.length
  gps.fail(1)
  gps.fix(8, 40)
  expect(gps.hints).toHaveLength(count)
  expect(gps.disabled).toBe(false)
  expect(gps.distances).toEqual([])
})

test('denial and absent geolocation disable GPS', () => {
  const gps = tracker()
  gps.fix(1, 0)
  gps.fail(1)
  gps.fix(3, 10)
  gps.fail(2)
  expect(gps.disabled).toBe(true)
  expect(gps.hints.at(-1)).toContain('unavailable')
  expect(gps.distances).toEqual([])
  gps.stop()
  let disabled = false
  watchDistance(undefined, Object.assign(new EventTarget(), { hidden: false }), () => {}, () => {}, () => { disabled = true })
  expect(disabled).toBe(true)
})
