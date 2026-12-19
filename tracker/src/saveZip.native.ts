import { Directory, File, Paths } from 'expo-file-system'
import { randomUUID } from 'expo-crypto'
import { shareAsync } from 'expo-sharing'

export const pluginUrl = 'https://app.nitka.fit/nitka-plugin.zip'

export async function saveZip(name: string, data: Uint8Array) {
  const dir = new Directory(Paths.cache, randomUUID())
  dir.create()
  try {
    const file = new File(dir, name)
    await file.write(data)
    await shareAsync(file.uri, { UTI: 'public.zip-archive' })
  } finally {
    dir.delete()
  }
}
