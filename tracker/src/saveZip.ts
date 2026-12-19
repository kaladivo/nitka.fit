export const pluginUrl = '/nitka-plugin.zip'

export function saveZip(name: string, data: Uint8Array) {
  const file = new Blob([new Uint8Array(data)], { type: 'application/zip' })
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.download = name
  link.href = url
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
