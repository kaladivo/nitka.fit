import { Millis, createRun, type OwnerId } from '@evolu/common'
import { installPolyfills } from '@evolu/common/polyfills'
import {
  InfiniteUpperBound, MessageType, RangeType, applyProtocolMessageAsClient,
  createProtocolMessageBuffer, createTimestampsBuffer, orderTimestampBytes, timestampBytesToTimestamp, type ProtocolMessage,
} from '@evolu/common/local-first'
import type { FitnessRecord } from '../shared/types.ts'
import { memoryStorage } from './memory.ts'
import { collect, replay } from './relay.ts'
import { parseViewerKey } from './viewerKey.ts'

installPolyfills()

export function isViewerKey(text: string) {
  return !!parseViewerKey(text)
}

export async function readEvolu(key: string): Promise<FitnessRecord> {
  const owner = parseViewerKey(key)
  if (!owner) throw new Error('Invalid viewer key')
  const logs = await collect(owner.id, send => readPages(owner.id, send))
  return replay(owner, logs, Millis.orThrow(Date.now())).record
}

export async function readPages(id: OwnerId, send: (frame: ProtocolMessage) => Promise<Uint8Array>) {
  const memory = memoryStorage()
  const run = createRun({ storage: memory.storage })
  try {
    // Evolu's automatic continuation requires a write key. For read-only pulls,
    // skip earlier timestamps and tell the relay we already have the boundary.
    for (;;) {
      const request = createProtocolMessageBuffer(id, { messageType: MessageType.Request })
      const timestamps = createTimestampsBuffer()
      const last = memory.last
      if (last) {
        request.addRange({ type: RangeType.Skip, upperBound: last })
        timestamps.add(timestampBytesToTimestamp(last))
      }
      request.addRange({ type: RangeType.Timestamps, upperBound: InfiniteUpperBound, timestamps })
      const before = memory.messages.size
      const response = await send(request.unwrap())
      const result = await run.orThrow(applyProtocolMessageAsClient(response))
      if (result.type !== 'Readonly') throw new Error('Sync failed')
      if (memory.messages.size === before) return memory.messages
      if (last && memory.last && orderTimestampBytes(last, memory.last) >= 0) throw new Error('Relay page did not advance')
    }
  } finally {
    await run[Symbol.asyncDispose]()
  }
}
