import { z } from 'zod'

export const chatGPTClient = 'https://chatgpt.com/oauth/client.json'
export const chatGPTCallback = 'https://chatgpt.com/connector_platform_oauth_redirect'

const includes = (value: string) => z.array(z.string()).refine(values => values.includes(value))
const metadata = z.object({
  client_id: z.literal(chatGPTClient),
  client_name: z.string().min(1),
  redirect_uris: includes(chatGPTCallback),
  grant_types: includes('authorization_code'),
  response_types: includes('code'),
  // The singular method is ChatGPT's preference. Nitka supports only the public PKCE flow for CIMD.
  token_endpoint_auth_methods_supported: includes('none'),
})

export async function verifyChatGPTClient() {
  try {
    const response = await fetch(chatGPTClient, { redirect: 'error', signal: AbortSignal.timeout(5000) })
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
    return metadata.safeParse(JSON.parse(Buffer.concat(chunks).toString())).success
  } catch {
    return false
  }
}
