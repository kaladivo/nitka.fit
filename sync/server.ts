import {
  Base64Url, Entropy32, Millis, OwnerSecret, base64UrlToUint8Array, createBuffer, createRandomBytes,
  createRun, createSharedOwner, createXChaCha20Poly1305, getOrThrow, id, maxMutationSize,
  type SharedOwner,
} from '@evolu/common'
import {
  DbChange, MessageType, applyProtocolMessageAsClient, createInitialTimestamp,
  createProtocolMessageForSync, createProtocolUploadFromCrdtMessages, decryptAndDecodeDbChange,
  defaultTimestampMaxDrift, encodeDbChange, orderTimestamp, parseProtocolHeader, receiveTimestamp, sendTimestamp,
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
      if (!request) socket.onopen = () => complete(new Uint8Array())
      else if (socket.readyState === WebSocket.OPEN) socket.send(request.slice())
      else fail()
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
  return successful.map(reply => reply.value)
}

export function replay(owner: SharedOwner, logs: Map<string, EncryptedCrdtMessage>[], now: Millis) {
  const history = new Map<string, CrdtMessage>()
  const decode = decryptAndDecodeDbChange(deps)
  for (const messages of logs) {
    for (const [key, message] of messages) {
      // Only an authenticated change can claim a timestamp across relays.
      if (history.has(key)) continue
      const change = decode(message, owner.encryptionKey)
      if (change.ok) history.set(key, { timestamp: message.timestamp, change: change.value })
    }
  }
  if (!history.size && logs.some(log => log.size)) throw new Error('No verifiable relay history')

  let clock = createInitialTimestamp(deps)
  const rows = new Map<string, Row>()
  const receive = receiveTimestamp(deps)
  const ordered = [...history.values()].sort((a, b) => orderTimestamp(a.timestamp, b.timestamp))
  for (const { change, timestamp } of ordered) {
    const next = receive(clock, timestamp, now)
    // Evolu quarantines future changes. A later request replays them when due.
    if (!next.ok && next.error.cause === 'remote') continue
    clock = next.ok ? next.value : next.error.timestamp
    if (change.table !== 'fitness' || typeof change.values.payload !== 'string') continue
    rows.set(change.id, { id: id('NitkaRow').orThrow(change.id), payload: change.values.payload })
  }
  return { clock, record: readRecord(rows.values()) }
}

/** The MCP request handler serializes this whole operation per fitness owner. */
export async function withRecord<T>(
  secret: string,
  callback: (record: FitnessRecord) => Promise<T>,
): Promise<T> {
  const encoded = Base64Url.fromUnknown(secret)
  if (!encoded.ok || secret.length !== 43) throw new Error('Invalid fitness credential')
  const owner = createSharedOwner(OwnerSecret.orThrow(Entropy32.orThrow(base64UrlToUint8Array(encoded.value))))
  let { clock, record } = replay(owner, await sync(owner), Millis.orThrow(Date.now()))
  const previous = recordRows(record)
  const result = await callback(record)
  const now = Millis.orThrow(Date.now())
  const writes = changes(previous, recordRows(record)).map(({ id, payload }) => {
    const next = sendTimestamp(deps)(clock, now)
    clock = next.ok ? next.value : next.error.timestamp
    const message = {
      timestamp: clock,
      change: DbChange.orThrow({
        table: 'fitness', id, values: { payload }, isInsert: true, isDelete: false,
      }),
    }
    const buffer = createBuffer()
    encodeDbChange(buffer, message)
    if (buffer.getLength() > maxMutationSize) throw new Error('Document too large to sync')
    return message
  })
  if (writes.length) await sync(owner, writes)
  return result
}
