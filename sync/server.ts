import {
  Base64Url, Entropy32, Millis, OwnerSecret, base64UrlToUint8Array, createBuffer,
  createRun, createSharedOwner, maxMutationSize, type SharedOwner,
} from '@evolu/common'
import {
  DbChange, applyProtocolMessageAsClient, createProtocolMessageForSync,
  createProtocolUploadFromCrdtMessages, encodeDbChange, sendTimestamp,
  type CrdtMessage, type ProtocolMessage,
} from '@evolu/common/local-first'
import type { FitnessRecord } from '../shared/types.ts'
import { memoryStorage } from './memory.ts'
import { collect, deps, replay } from './relay.ts'
import { changes, nutritionRows, planWrites, recordRows } from './rows.ts'

function sync(owner: SharedOwner, writes?: CrdtMessage[]) {
  return collect(owner.id, async request => {
    const { storage, messages } = memoryStorage()
    await using run = createRun({ storage })
    const send = async (frame: ProtocolMessage) =>
      run.orThrow(applyProtocolMessageAsClient(await request(frame), { writeKey: owner.writeKey }))
    if (writes?.length) {
      const upload = createProtocolUploadFromCrdtMessages(deps)(owner, [writes[0], ...writes.slice(1)])
      if (!upload.isComplete) throw new Error('Change too large')
      if ((await send(upload.message)).type !== 'Converged') throw new Error('Upload failed')
    } else {
      let result = await send(createProtocolMessageForSync({ storage })(owner.id))
      while (result.type === 'Response') result = await send(result.message)
      if (result.type !== 'Converged') throw new Error('Sync failed')
    }
    return messages
  })
}

/** The MCP request handler serializes this whole operation per fitness owner. */
export async function withRecord<T>(
  secret: string,
  callback: (record: FitnessRecord) => Promise<T>,
  source?: { actor: string; onChange: (event: string) => void },
): Promise<T> {
  const encoded = Base64Url.fromUnknown(secret)
  if (!encoded.ok || secret.length !== 43) throw new Error('Invalid fitness credential')
  const owner = createSharedOwner(OwnerSecret.orThrow(Entropy32.orThrow(base64UrlToUint8Array(encoded.value))))
  let { clock, record, edits } = replay(owner, await sync(owner), Millis.orThrow(Date.now()))
  const plans = structuredClone(record.plans)
  const previous = recordRows(record)
  const previousNutrition = nutritionRows(record)
  const result = await callback(record)
  const now = Millis.orThrow(Date.now())
  const rows = changes(previous, recordRows(record))
  const event = crypto.randomUUID()
  const edited = planWrites(rows, plans, record.plans, edits, source && { actor: source.actor, event, at: now })
  const nutrition = changes(previousNutrition, nutritionRows(record))
  const writes = [
    ...rows.map(row => ({ ...row, table: 'fitness' })),
    ...nutrition.map(row => ({ ...row, table: 'nutrition' })),
  ].map(({ table, id, payload }) => {
    const next = sendTimestamp(deps)(clock, now)
    clock = next.ok ? next.value : next.error.timestamp
    const message = {
      timestamp: clock,
      change: DbChange.orThrow({
        table, id, values: { payload }, isInsert: true, isDelete: false,
      }),
    }
    const buffer = createBuffer()
    encodeDbChange(buffer, message)
    if (buffer.getLength() > maxMutationSize) throw new Error('Document too large to sync')
    return message
  })
  if (writes.length) await sync(owner, writes)
  if (edited) source?.onChange(event)
  return result
}
