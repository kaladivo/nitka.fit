import type { Connection, ProfileStore } from '../../../shared/types'
import { chatGPTCallback, isDesktopCallback, nitkaPluginClient } from '../../../shared/chatgpt'

export const service = 'https://mcp.nitka.fit'
export const providers = {
  ChatGPT: {
    url: 'https://chatgpt.com/plugins',
    callback: chatGPTCallback,
    steps: 'On desktop, open Settings → MCP servers. If Nitka is missing, choose Add server → Streamable HTTP and paste the URL below. Save, restart and choose Authenticate. Approve on the same computer.\n\nOn ChatGPT web, open Plugins → + → Add custom MCP server. Name it Nitka Fitness and paste the URL below. Choose OAuth with CIMD or Dynamic Client Registration (DCR). Review the warning and, if you agree, check the box and select Create as a plugin.',
  },
  Claude: {
    url: 'https://claude.ai/customize/connectors',
    callback: 'https://claude.ai/api/mcp/auth_callback',
    steps: 'In Connectors, select Add custom connector. Paste the URL, choose OAuth and select automatic registration. Add Nitka and tap Connect.',
  },
}
export type Assistant = keyof typeof providers
export type Consent = { request: string; name: Assistant | 'Desktop app' }
export type Status = 'pending' | 'active' | 'disconnected'

export class LinkingError extends Error {}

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
  if (path === 'consent' && response.status === 410) {
    throw new LinkingError('This request expired or was replaced. Start sign-in again and use the newest tab.')
  }
  if (!response.ok) throw new Error('Connection request failed')
  return response.json()
}

export const getConsent = () => request<Consent>('consent')

export async function decide(store: ProfileStore, consent: Consent, allow: boolean) {
  const { redirect, connection } = await request<{ redirect: string; connection?: Connection }>('consent', {
    request: consent.request, allow, ...(allow && { secret: store.secret }),
  })
  const target = redirect.split('?', 1)[0]
  const valid = consent.name === 'Desktop app'
    ? isDesktopCallback(target)
    : target === providers[consent.name].callback || (consent.name === 'ChatGPT' && target === nitkaPluginClient.callback)
  if (!valid || !redirect.includes('?')) throw new LinkingError('Nitka blocked an unexpected return address. Start sign-in again from your assistant.')
  if (allow) {
    if (!connection?.revokeKey || !connection.id || connection.name !== consent.name) throw new Error('Missing connection')
    try {
      await store.setConnections([...store.connections, connection])
    } catch {
      await revoke(connection).catch(() => {})
      throw new LinkingError('Couldn’t save the connection on this device. Reopen Nitka in your usual browser and start sign-in again.')
    }
  }
  return redirect
}

export async function checkStatus({ id, revokeKey }: Connection) {
  const result = await request<{ status: Status }>('status', { id, revokeKey })
  return result.status
}

export async function revoke({ id, revokeKey }: Connection) {
  const result = await request<{ status: Status }>('disconnect', { id, revokeKey })
  if (result.status !== 'disconnected') throw new Error('Access may still be active')
}

export async function disconnect(store: ProfileStore, link: Connection) {
  await revoke(link)
  await store.setConnections(store.connections.filter(entry => entry.id !== link.id))
}
