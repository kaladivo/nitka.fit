import { z } from 'zod'
import { chatGPTCallback, nitkaPluginClient } from '../shared/chatgpt.ts'

export const desktopClient = {
  name: 'Desktop app', id: 'https://chatgpt.com/oauth/codex/client.json', callback: 'http://127.0.0.1/callback',
} as const

export const assistants = [
  { name: 'ChatGPT', id: 'https://chatgpt.com/oauth/client.json', callback: chatGPTCallback },
  nitkaPluginClient,
  { name: 'Claude', id: 'https://claude.ai/oauth/mcp-oauth-client-metadata', callback: 'https://claude.ai/api/mcp/auth_callback' },
  desktopClient,
] as const

const includes = (value: string) => z.array(z.string()).refine(values => values.includes(value))
const metadata = (client: typeof assistants[number]) => z.object({
  client_id: z.literal(client.id),
  client_name: z.string().min(1),
  redirect_uris: includes(client.callback),
  grant_types: includes('authorization_code'),
  response_types: includes('code'),
  token_endpoint_auth_methods_supported: includes('none').optional(),
  token_endpoint_auth_method: z.string().optional(),
}).refine(value => value.token_endpoint_auth_methods_supported !== undefined || value.token_endpoint_auth_method === 'none')

export async function verifyClient(client: typeof assistants[number]) {
  try {
    const response = await fetch(client.id, { redirect: 'error', signal: AbortSignal.timeout(5000) })
    const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
    if (response.status !== 200 || type !== 'application/json' || !response.body) {
      await response.body?.cancel()
      return false
    }
    const chunks: Uint8Array[] = []
    let size = 0
    for await (const chunk of response.body) {
      size += chunk.byteLength
      if (size > 16_384) return false
      chunks.push(chunk)
    }
    return metadata(client).safeParse(JSON.parse(Buffer.concat(chunks).toString())).success
  } catch {
    return false
  }
}
