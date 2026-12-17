import { NonNegativeInt, ok, uint8ArrayToBase64Url } from '@evolu/common'
import {
  InfiniteUpperBound, RangeType, orderTimestampBytes, testFingerprintTimestamps,
  timestampToTimestampBytes, type EncryptedCrdtMessage, type Storage, type TimestampBytes,
} from '@evolu/common/local-first'

// Each request reconciles a single owner. Nothing outlives the request.
export function memoryStorage() {
  const messages = new Map<string, EncryptedCrdtMessage>()
  const keys: TimestampBytes[] = []
  const fingerprint = (start: number, end: number) => testFingerprintTimestamps(keys.slice(start, end))

  const storage: Storage = {
    getSize: () => NonNegativeInt.orThrow(keys.length),
    fingerprint: (_, begin, end) => fingerprint(begin, end),
    fingerprintRanges: (_, buckets, upperBound = InfiniteUpperBound) =>
      buckets.map((end, i) => ({
        type: RangeType.Fingerprint,
        upperBound: i === buckets.length - 1 ? upperBound : keys[end],
        fingerprint: fingerprint(buckets[i - 1] ?? 0, end),
      })),
    findLowerBound: (_, begin, end, bound) => {
      if (bound === InfiniteUpperBound) return end
      let low: number = begin, high: number = end
      while (low < high) {
        const mid = Math.floor((low + high) / 2)
        if (orderTimestampBytes(keys[mid], bound) < 0) low = mid + 1
        else high = mid
      }
      return NonNegativeInt.orThrow(low)
    },
    iterate: (_, begin, end, callback) => {
      for (let i: number = begin; i < end; i++) {
        if (!callback(keys[i], NonNegativeInt.orThrow(i))) break
      }
    },
    readDbChange: (_, timestamp) => messages.get(uint8ArrayToBase64Url(timestamp))!.change,
    writeMessages: (_, batch) => () => {
      for (const message of batch) {
        const bytes = timestampToTimestampBytes(message.timestamp)
        const key = uint8ArrayToBase64Url(bytes)
        if (messages.has(key)) continue
        messages.set(key, message)
        keys.push(bytes)
      }
      keys.sort(orderTimestampBytes)
      return ok()
    },
  }
  return { messages, storage, get last() { return keys.at(-1) } }
}
