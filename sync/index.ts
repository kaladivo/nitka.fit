import { createAppOwner, createEvolu, getOrThrow } from '@evolu/common'
import { createEvoluDeps, createRun } from '@evolu/web'
import type { Connection, ProfileRequest } from '../shared/types.ts'
import { whileCurrent } from './logout.ts'
import { appName, exclusive, open, openApp, selectAccount } from './profile.ts'
import { profileData, ProfileError, schema } from './profileData.ts'
import { parseRecoverySecret } from './recovery.ts'
import { relays } from './rows.ts'

const run = createRun(createEvoluDeps())
const auth = { type: 'InstantStart' } as const

export function openProfile(request?: ProfileRequest) {
  return open(run, auth, request)
}

async function currentAccountId() {
  if (await run.deps.getDevicePersistence() === 'NotPersisted') return null
  await using app = await openApp(run, auth)
  return await selectAccount(app)
}

export async function prepareDeletion(input?: string) {
  const secret = parseRecoverySecret(input)
  if (input !== undefined && !secret) throw new ProfileError('Check your recovery secret and try again.')
  const appOwner = secret && createAppOwner(secret)
  const accountId = appOwner?.id ?? await exclusive(run, currentAccountId)
  if (!accountId) return null

  const remove = async (revoke: (link: Connection) => Promise<void>) => {
    try {
      await exclusive(run, async () => {
        await using app = await openApp(run, auth)
        if (appOwner && !app.appOwners.get().some(owner => owner.id === accountId)) {
          // A recovery attempt must never leave a new login on this device.
          await using db = await run.ok(createEvolu(schema, { appName, appOwner, transports: relays, memoryOnly: true }))
          await profileData(db, run.deps.syncState).clearAccount(revoke)
          return
        }

        if (!appOwner && await selectAccount(app) !== accountId) {
          throw new ProfileError('Your login changed. Reload this page to review the current account.')
        }
        app.open(accountId)
        const current = app.current.get()
        if (current?.appOwner.id !== accountId) throw new ProfileError('Couldn’t open this account. Try again.')
        await whileCurrent(app.current, current, async () => {
          const profile = profileData(await current.evolu, run.deps.syncState)
          await profile.clearAccount(revoke)
        })
        getOrThrow(await app.remove(accountId))
      })
    } catch (error) {
      if (error instanceof ProfileError) throw error
      throw new Error('Couldn’t finish deleting the account. Please try again.')
    }
  }
  return { accountId, signedIn: !appOwner, remove }
}
