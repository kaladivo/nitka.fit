import { expect, test } from 'bun:test'
import { appLink } from './links'

test('native links select a destination and never supply a decision or secret', () => {
  const request = 'A'.repeat(43)
  expect(appLink('nitka://approve/' + request)).toEqual({ kind: 'approve', request })
  expect(appLink('nitka://workout')).toEqual({ kind: 'workout' })
  for (const prefix of ['exercise/', '?exercise=']) {
    expect(appLink('nitka://' + prefix + 'bench-press')).toEqual({ kind: 'exercise', id: 'bench-press' })
  }
  for (const url of ['nitka://approve', 'nitka://approve/' + request + '?allow=1',
    'nitka://exercise/../x', 'nitka://workout#secret', 'https://other.invalid/?exercise=bench']) {
    expect(appLink(url)).toBeUndefined()
  }
})
