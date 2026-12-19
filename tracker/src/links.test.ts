import { expect, test } from 'bun:test'
import { appLink } from './links'

test('native links select a destination and never supply a decision or secret', () => {
  const request = 'A'.repeat(43)
  expect(appLink('nitka://approve/' + request)).toEqual({ kind: 'approve', request })
  expect(appLink('nitka://workout')).toEqual({ kind: 'workout' })
  const key = '8FFED1F5-693C-438E-A29A-40451F672E75'
  expect(appLink('nitka://workout/' + key + '/finish')).toEqual({ kind: 'workout', key, finish: true })
  expect(appLink('nitka://workout/' + key + '/log')).toBeUndefined()
  expect(appLink('nitka://workout/' + key + '/finish?complete=1')).toBeUndefined()
  for (const prefix of ['exercise/', '?exercise=']) {
    expect(appLink('nitka://' + prefix + 'bench-press')).toEqual({ kind: 'exercise', id: 'bench-press' })
  }
  for (const url of ['nitka://approve', 'nitka://approve/' + request + '?allow=1',
    'nitka://exercise/../x', 'nitka://workout#secret', 'https://other.invalid/?exercise=bench']) {
    expect(appLink(url)).toBeUndefined()
  }
})
