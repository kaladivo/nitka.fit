import type { Connection, ProfileStore } from '../../../shared/types'
import { chatGPTCallback } from '../../../shared/chatgpt'

export const service = 'https://mcp.nitka.fit'
export const providers = {
  ChatGPT: {
    url: 'https://chatgpt.com/plugins',
    callback: chatGPTCallback,
    steps: 'On ChatGPT web, open Plugins → + → Add custom MCP server. Name it Nitka Fitness and paste the server URL below.\n\nChoose OAuth with CIMD or Dynamic Client Registration (DCR). Leave the client ID and secret blank.\n\nReview the warning. If you agree, check “I understand and want to continue” and select Create as a plugin. Install it and ask @Nitka Fitness to show your week in a new chat.',
  },
  Claude: {
    url: 'https://claude.ai/customize/connectors',
    callback: 'https://claude.ai/api/mcp/auth_callback',
    steps: 'In Connectors, select Add custom connector. Paste the URL, choose OAuth and select automatic registration. Add Nitka and tap Connect.',
  },
}
export type Assistant = keyof typeof providers
export type Consent = { request: string; name: Assistant }
export type Status = 'pending' | 'active' | 'disconnected'

async function request<T>(path: string, data?: object): Promise<T> {
  const response = await fetch(service + '/connections/' + path, {
    method: data ? 'POST' : 'GET',
    headers: data ? { 'Content-Type': 'application/json' } : {},
    body: data ? JSON.stringify(data) : undefined,
    credentials: 'include',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(30_000),
  })
  if (!response.ok) throw new Error('Connection request failed')
  return response.json()
}

export const getConsent = () => request<Consent>('consent')

export async function decide(store: ProfileStore, consent: Consent, allow: boolean) {
  const { redirect, connection } = await request<{ redirect: string; connection?: Connection }>('consent', {
    request: consent.request, allow, ...(allow && { secret: store.secret }),
  })
  if (!redirect.startsWith(providers[consent.name].callback + '?')) throw new Error('Unexpected callback')
  if (allow) {
    if (!connection?.revokeKey || !connection.id || connection.name !== consent.name) throw new Error('Missing connection')
    await store.setConnections([...store.connections, connection])
  }
  return redirect
}

export async function checkStatus({ id, revokeKey }: Connection) {
  const result = await request<{ status: Status }>('status', { id, revokeKey })
  return result.status
}

export async function disconnect(store: ProfileStore, { id, revokeKey }: Connection) {
  const result = await request<{ status: Status }>('disconnect', { id, revokeKey })
  if (result.status !== 'disconnected') throw new Error('Access may still be active')
  await store.setConnections(store.connections.filter(entry => entry.id !== id))
}
