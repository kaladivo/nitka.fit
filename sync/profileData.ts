import {
  OwnerSecret, String as Text, createIdFromString, createQueryBuilder, createSharedOwner,
  createSlip21, id, maxMutationSize, type AppOwnerEvolu, type Owner, type ReadonlyStore, type SyncState,
} from '@evolu/common'
import type { Connection } from '../shared/types.ts'
import { confirmSync } from './logout.ts'
import { relays, type Row } from './rows.ts'

const table = { id: id('NitkaRow'), payload: Text }
export const schema = { fitness: table, nutrition: table, connection: table, membership: table, _alerts: table }
export const membershipId = createIdFromString<'NitkaRow'>('account')
const query = createQueryBuilder(schema)

export class ProfileError extends Error {}

export function profileData(db: AppOwnerEvolu<typeof schema>, syncState: ReadonlyStore<SyncState | null>) {
  const master = db.appOwner
  const secret = OwnerSecret.orThrow(createSlip21(master.encryptionKey, ['Nitka', 'fitness', 1]))
  const fitness = createSharedOwner(secret)
  const release = db.useOwner(fitness)
  const data = query(q => q.selectFrom('fitness').select(['id', 'payload'])
    .where('ownerId', '=', fitness.id).orderBy('id'))
  const nutrition = query(q => q.selectFrom('nutrition').select(['id', 'payload'])
    .where('ownerId', '=', fitness.id).orderBy('id'))
  const privateData = query(q => q.selectFrom('connection').select(['id', 'payload'])
    .where('ownerId', '=', master.id).orderBy('id'))

  const membership = query(q => q.selectFrom('membership').select(['id', 'payload'])
    .where('ownerId', '=', master.id).where('id', '=', membershipId))

  async function commit(owner: Owner, ...batches: [table: keyof typeof schema, rows: Row[]][]) {
    const writes = batches.flatMap(([table, rows]) => rows.map(row => ({ table, row })))
    if (writes.some(({ table, row }) => db.getMutationSize(table, row) > maxMutationSize)) {
      throw new Error('One of these documents is too large to sync.')
    }
    await Promise.all(writes.map(({ table, row }) => new Promise<void>((onSuccess, onError) => {
      db.upsert(table, row, { owner, onSuccess, onError })
    })))
  }

  async function clearAccount(revoke: (link: Connection) => Promise<void>) {
    const reconcile = () => confirmSync(db, syncState, [master, fitness], 12_000, relays.length)
    if (!await reconcile()) throw new ProfileError('Both sync relays must be online before you can delete your account. Try again later.')
    const links = await db.loadQuery(privateData, { cache: false })
    try {
      await Promise.all(links.flatMap(row => row.payload ? [revoke(JSON.parse(row.payload))] : []))
    } catch {
      throw new ProfileError('Couldn’t disconnect every assistant. Some may already be disconnected. Retry deletion.')
    }
    const clear = (rows: readonly { id: Row['id']; payload: string | null }[]) =>
      rows.filter(row => row.payload).map(({ id }) => ({ id, payload: '' }))
    const [records, food] = await Promise.all([data, nutrition].map(q => db.loadQuery(q, { cache: false })))
    if (!records.length && !food.length && !links.length && await db.devicePersistence === 'NotPersisted') {
      const [receipt] = await db.loadQuery(membership, { cache: false })
      if (!receipt) throw new ProfileError('No synced profile found. Check your secret or try deleting from a device with your record.')
    }
    await Promise.all([
      commit(fitness, ['fitness', clear(records)], ['nutrition', clear(food)]),
      commit(master, ['connection', clear(links)]),
    ])
    async function verifyClear() {
      if (!await reconcile()) throw new ProfileError('Couldn’t confirm deletion on both relays. Retry to finish.')
      const results = await Promise.all([data, nutrition, privateData].map(q => db.loadQuery(q, { cache: false })))
      if (results.some(rows => rows.some(row => row.payload))) {
        throw new ProfileError('Deletion is incomplete. Stop editing on other devices and try again.')
      }
    }
    await verifyClear()
    await commit(master, ['membership', [{ id: membershipId, payload: 'deleted' }]])
    await verifyClear()
    const [marker] = await db.loadQuery(membership, { cache: false })
    if (marker?.payload !== 'deleted') throw new ProfileError('Couldn’t confirm deletion. Please try again.')
  }

  return { master, fitness, secret, release, data, nutrition, privateData, membership, commit, clearAccount }
}
