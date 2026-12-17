import {
  Base64Url, OwnerEncryptionKey, OwnerId, base64UrlToUint8Array, createSharedReadonlyOwner,
  uint8ArrayToBase64Url, type SharedOwner, type SharedReadonlyOwner,
} from '@evolu/common'

const prefix = 'nitka-view-v1'

export function viewerKey(fitness: SharedOwner) {
  const { id, encryptionKey } = createSharedReadonlyOwner(fitness)
  return [prefix, id, uint8ArrayToBase64Url(encryptionKey)].join('.')
}

export function parseViewerKey(input: string): SharedReadonlyOwner | undefined {
  const [version, owner, key, extra] = input.trim().split('.')
  if (version !== prefix || key?.length !== 43 || extra !== undefined) return
  const id = OwnerId.fromUnknown(owner)
  const encoded = Base64Url.fromUnknown(key)
  if (!id.ok || !encoded.ok) return
  const encryptionKey = OwnerEncryptionKey.fromUnknown(base64UrlToUint8Array(encoded.value))
  if (encryptionKey.ok) return { type: 'SharedReadonlyOwner', id: id.value, encryptionKey: encryptionKey.value }
}
