import {
  Base64Url, Entropy32, Millis, OwnerSecret, base64UrlToUint8Array, createRandomBytes,
  createRun, createSharedOwner, createXChaCha20Poly1305, getOrThrow, id,
  type SharedOwner,
} from '@evolu/common'
import {
  DbChange, MessageType, applyProtocolMessageAsClient, createInitialTimestamp,
  createProtocolMessageForSync, createProtocolUploadFromCrdtMessages, decryptAndDecodeDbChange,
  defaultTimestampMaxDrift, orderTimestamp, parseProtocolHeader, receiveTimestamp, sendTimestamp,
  type CrdtMessage, type EncryptedCrdtMessage, type ProtocolMessage,
} from '@evolu/common/local-first'
import type { FitnessRecord } from '../shared/types.ts'
import { memoryStorage } from './memory.ts'
import { changes, readRecord, recordRows, relays, type Row } from './rows.ts'

const deps = {
  randomBytes: createRandomBytes(),
  xChaCha20Poly1305: createXChaCha20Poly1305(),
  timestampConfig: { maxDrift: defaultTimestampMaxDrift },
}

async function exchange(url: string, owner: SharedOwner, writes?: CrdtMessage[]) {
  const { storage, messages } = memoryStorage()
  const run = createRun({ storage })
  const socket = new WebSocket(url)
  socket.binaryType = 'arraybuffer'
  const signal = AbortSignal.timeout(8_000)
  try {
    const receive = (request?: ProtocolMessage) => new Promise<Uint8Array>((resolve, reject) => {
      const fail = () => reject(new Error('Relay unavailable'))
      const complete = (bytes: Uint8Array) => {
        signal.removeEventListener('abort', fail)
        resolve(bytes)
      }
      signal.throwIfAborted()
      signal.addEventListener('abort', fail, { once: true })
      socket.onclose = socket.onerror = fail
      socket.onmessage = event => {
        if (event.data instanceof ArrayBuffer) complete(new Uint8Array(event.data))
      }
      if (request) socket.send(request.slice())
      else socket.onopen = () => complete(new Uint8Array())
    })
    await receive()
    const send = async (request: ProtocolMessage) => {
      const response = await receive(request)
      const header = getOrThrow(parseProtocolHeader(response))
      if (header.ownerId !== owner.id || header.messageType !== MessageType.Response) {
        throw new Error('Invalid relay response')
      }
      return run.orThrow(applyProtocolMessageAsClient(response, { writeKey: owner.writeKey }))
    }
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
  } finally {
    socket.close()
    await run[Symbol.asyncDispose]()
  }
}

async function sync(owner: SharedOwner, writes?: CrdtMessage[]) {
  const replies = await Promise.allSettled(relays.map(({ url }) => exchange(url, owner, writes)))
  const successful = replies.filter(reply => reply.status === 'fulfilled')
  if (!successful.length) throw new Error('Could not sync with either fitness relay')
  const history = new Map<string, EncryptedCrdtMessage>()
  for (const { value } of successful) {
    for (const [timestamp, message] of value) history.set(timestamp, message)
  }
  return [...history.values()].sort((a, b) => orderTimestamp(a.timestamp, b.timestamp))
}

const pending = new Map<string, Promise<void>>()

export async function withRecord<T>(
  secret: string,
  callback: (record: FitnessRecord) => Promise<T>,
): Promise<T> {
  const encoded = Base64Url.fromUnknown(secret)
  if (!encoded.ok || secret.length !== 43) throw new Error('Invalid fitness credential')
  const owner = createSharedOwner(OwnerSecret.orThrow(Entropy32.orThrow(base64UrlToUint8Array(encoded.value))))
  const prior = pending.get(owner.id)
  const { promise, resolve } = Promise.withResolvers<void>()
  pending.set(owner.id, promise)
  try {
    await prior
    return await transact(owner, callback)
  } finally {
    resolve()
    if (pending.get(owner.id) === promise) pending.delete(owner.id)
  }
}

async function transact<T>(owner: SharedOwner, callback: (record: FitnessRecord) => Promise<T>) {
  const history = await sync(owner)
  let clock = createInitialTimestamp(deps)
  const rows = new Map<string, Row>()
  for (const message of history) {
    const change = getOrThrow(decryptAndDecodeDbChange(deps)(message, owner.encryptionKey))
    clock = getOrThrow(receiveTimestamp(deps)(clock, message.timestamp, Millis.orThrow(Date.now())))
    if (change.table !== 'fitness' || typeof change.values.payload !== 'string') continue
    rows.set(change.id, { id: id('NitkaRow').orThrow(change.id), payload: change.values.payload })
  }
  const record = readRecord(rows.values())
  const previous = recordRows(record)
  const result = await callback(record)
  const writes = changes(previous, recordRows(record)).map(({ id, payload }) => {
    clock = getOrThrow(sendTimestamp(deps)(clock, Millis.orThrow(Date.now())))
    return {
      timestamp: clock,
      change: DbChange.orThrow({
        table: 'fitness', id, values: { payload }, isInsert: true, isDelete: false,
      }),
    }
  })
  if (writes.length) await sync(owner, writes)
  return result
}
