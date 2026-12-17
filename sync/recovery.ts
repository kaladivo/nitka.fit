import {
  Base64Url, MnemonicFromString, OwnerSecret, base64UrlToUint8Array, createSlip21,
  mnemonicToOwnerSecret, uint8ArrayToBase64Url,
} from '@evolu/common'

const prefix = 'nitka-v1'

export function recoverySecret(master: OwnerSecret): string {
  const checksum = createSlip21(master, ['Nitka', 'recovery', 1]).slice(0, 4)
  return [prefix, uint8ArrayToBase64Url(master), uint8ArrayToBase64Url(checksum)].join('.')
}

export function parseRecoverySecret(input: string): OwnerSecret | undefined {
  const value = input.trim()
  const [version, key] = value.split('.')
  if (version === prefix) {
    if (key?.length !== 43) return
    const base64 = Base64Url.fromUnknown(key)
    if (!base64.ok) return
    const master = OwnerSecret.orThrow(base64UrlToUint8Array(base64.value))
    if (recoverySecret(master) === value) return master
    return
  }

  const legacy = MnemonicFromString.fromUnknown(value)
  if (legacy.ok && legacy.value.split(' ').length === 24) return mnemonicToOwnerSecret(legacy.value)
}
