import {
  AppName, MnemonicFromString, OwnerSecret, String as Text, createEvoluApp,
  createQueryBuilder, createSharedOwner, createSlip21, getOrThrow, id,
  maxMutationSize, mnemonicToOwnerSecret, uint8ArrayToBase64Url, type Owner,
} from '@evolu/common'
import { createEvoluDeps, createRun } from '@evolu/web'
import type { Connection, ProfileStore } from '../shared/types.ts'
import { viewerKey } from './viewerKey.ts'
import { changes, connectionRows, readRecord, recordRows, relays, type Row } from './rows.ts'

const table = { id: id('NitkaRow'), payload: Text }
const schema = { fitness: table, connection: table }
const query = createQueryBuilder(schema)
const run = createRun(createEvoluDeps())

export async function openProfile(phrase?: string): Promise<ProfileStore> {
  const restoring = phrase === undefined ? undefined : MnemonicFromString.fromUnknown(phrase)
  if (restoring && (!restoring.ok || restoring.value.split(' ').length !== 24)) {
    throw new Error('Check the 24 words of your recovery phrase.')
  }
  if (await run.deps.getDevicePersistence() === 'NotPersisted') {
    throw new Error('Storage unavailable. Open Nitka outside private browsing to keep your workouts.')
  }
  const app = await run.orThrow(createEvoluApp(schema, {
    appName: AppName.orThrow('Nitka'),
    createFirstAppOwner: !restoring,
    startAppOwnerId: restoring ? null : undefined,
    auth: { type: 'InstantStart' },
    transports: relays,
  }))
  try {
    if (restoring) getOrThrow(await app.add(mnemonicToOwnerSecret(restoring.value)))
    const current = app.current.get()
    if (!current) throw new Error('No profile available. Restore your recovery phrase.')
    const db = await current.evolu
    const master = db.appOwner
    const secret = OwnerSecret.orThrow(createSlip21(master.encryptionKey, ['Nitka', 'fitness', 1]))
    const fitness = createSharedOwner(secret)
    const release = db.useOwner(fitness)
    const data = query(q => q.selectFrom('fitness').select(['id', 'payload'])
      .where('ownerId', '=', fitness.id).orderBy('id'))
    const privateData = query(q => q.selectFrom('connection').select(['id', 'payload'])
      .where('ownerId', '=', master.id).orderBy('id'))

    const listeners = new Set<() => void>()
    const notify = () => listeners.forEach(callback => callback())
    const unsubscribe = [db.subscribeQuery(data)(notify), db.subscribeQuery(privateData)(notify)]
    await Promise.all([db.loadQuery(data, { cache: false }), db.loadQuery(privateData, { cache: false })])
    const snapshot = () => readRecord(db.getQueryRows(data))
    const connections = (): Connection[] => db.getQueryRows(privateData)
      .flatMap(row => row.payload ? [JSON.parse(row.payload)] : [])

    const write = (target: keyof typeof schema, owner: Owner, rows: Row[]) => {
      if (rows.some(row => db.getMutationSize(target, row) > maxMutationSize)) {
        throw new Error('One of these documents is too large to sync.')
      }
      return Promise.all(rows.map(row => new Promise<void>((onSuccess, onError) => {
        db.upsert(target, row, { owner, onSuccess, onError })
      })))
    }

    let pending = Promise.resolve()
    const enqueue = (save: () => Promise<void[]>) => {
      const done = pending.then(save).then(() => {})
      pending = done.catch(() => {})
      return done
    }
    return {
      phrase: master.mnemonic,
      secret: uint8ArrayToBase64Url(secret),
      viewerKey: viewerKey(fitness),
      snapshot,
      get connections() { return connections() },
      subscribe(callback) {
        listeners.add(callback)
        return () => listeners.delete(callback)
      },
      save(record, previous = snapshot()) {
        const rows = changes(recordRows(previous), recordRows(record))
        return enqueue(() => write('fitness', fitness, rows))
      },
      setConnections(list, previous = connections()) {
        const rows = changes(connectionRows(previous), connectionRows(list))
        return enqueue(() => write('connection', master, rows))
      },
      async close() {
        await pending
        listeners.clear()
        unsubscribe.forEach(stop => stop())
        release()
        await app[Symbol.asyncDispose]()
      },
    }
  } catch (error) {
    await app[Symbol.asyncDispose]()
    throw error
  }
}
