import { createEvoluDeps, createRun } from '@evolu/web'
import type { ProfileRequest } from '../shared/types.ts'
import { open } from './profile.ts'

const run = createRun(createEvoluDeps())

export function openProfile(request?: ProfileRequest) {
  return open(run, { type: 'InstantStart' }, request)
}
