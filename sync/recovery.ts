import {
  Base64Url, MnemonicFromString, OwnerSecret, base64UrlToUint8Array, createSlip21,
  mnemonicToOwnerSecret, uint8ArrayToBase64Url,
} from '@evolu/common'

const prefix = 'nitka-v1'

export function recoverySecret(master: OwnerSecret): string {
  const checksum = createSlip21(master, ['Nitka', 'recovery', 1]).slice(0, 4)
  return [prefix, uint8ArrayToBase64Url(master), uint8ArrayToBase64Url(checksum)].join('.')
}

export function parseRecoverySecret(input: unknown): OwnerSecret | undefined {
  if (typeof input !== 'string') return
  const value = input.trim()
  const [version, key] = value.split('.')
  if (version === prefix) {
    if (key?.length !== 43) return
    const base64 = Base64Url.fromUnknown(key)
    if (!base64.ok) return
    const master = OwnerSecret.fromUnknown(base64UrlToUint8Array(base64.value))
    if (master.ok && recoverySecret(master.value) === value) return master.value
    return
  }

  const legacy = MnemonicFromString.fromUnknown(value)
  if (legacy.ok && legacy.value.split(' ').length === 24) return mnemonicToOwnerSecret(legacy.value)
}
