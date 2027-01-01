import {
  createRandomBytes, createXChaCha20Poly1305, getOrThrow, id,
  type Millis, type OwnerId, type ReadonlyOwner,
} from '@evolu/common'
import {
  MessageType, createInitialTimestamp, decryptAndDecodeDbChange, defaultTimestampMaxDrift,
  orderTimestamp, parseProtocolHeader, receiveTimestamp, type CrdtMessage,
  type EncryptedCrdtMessage, type ProtocolMessage,
} from '@evolu/common/local-first'
import { readNutrition, readRecord, relays, type Row } from './rows.ts'
import type { PlanEdit } from '../shared/planChanges.ts'

export const deps = {
  randomBytes: createRandomBytes(),
  xChaCha20Poly1305: createXChaCha20Poly1305(),
  timestampConfig: { maxDrift: defaultTimestampMaxDrift },
}

type Send = (request: ProtocolMessage) => Promise<Uint8Array>
type Transfer<T> = (send: Send) => Promise<T>

async function exchange<T>(url: string, ownerId: OwnerId, transfer: Transfer<T>) {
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
      if (header.ownerId !== ownerId || header.messageType !== MessageType.Response) {
        throw new Error('Invalid relay response')
      }
      return response
    }
    return await transfer(send)
  } finally {
    socket.close()
  }
}

export async function collect<T>(ownerId: OwnerId, transfer: Transfer<T>) {
  const replies = await Promise.allSettled(relays.map(({ url }) => exchange(url, ownerId, transfer)))
  const successful = replies.filter(reply => reply.status === 'fulfilled')
  if (!successful.length) throw new Error('Could not sync with either fitness relay')
  return successful.map(reply => reply.value)
}

export function replay(owner: ReadonlyOwner, logs: Map<string, EncryptedCrdtMessage>[], now: Millis) {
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
  const tables = { fitness: new Map<string, Row>(), nutrition: new Map<string, Row>() }
  const receive = receiveTimestamp(deps)
  const ordered = [...history.values()].sort((a, b) => orderTimestamp(a.timestamp, b.timestamp))
  for (const { change, timestamp } of ordered) {
    const next = receive(clock, timestamp, now)
    // Evolu quarantines future changes. A later request replays them when due.
    if (!next.ok && next.error.cause === 'remote') continue
    clock = next.ok ? next.value : next.error.timestamp
    if (change.table !== 'fitness' && change.table !== 'nutrition' || typeof change.values.payload !== 'string') continue
    tables[change.table].set(change.id, { id: id('NitkaRow').orThrow(change.id), payload: change.values.payload })
  }
  const edits: PlanEdit[] = []
  const record = { ...readRecord(tables.fitness.values(), edits), ...readNutrition(tables.nutrition.values()) }
  return { clock, record, edits }
}
