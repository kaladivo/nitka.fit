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
export type Consent = { request: string; name: Assistant | 'Desktop app'; pin?: string; redirect?: string }
export type Pairing = { request: string; pin: string }
export type Status = 'pending' | 'active' | 'disconnected'

export class LinkingError extends Error {}

async function request<T>(path: string, data?: object, pairing?: Pairing): Promise<T> {
  const native = !!pairing || globalThis.navigator?.product === 'ReactNative'
  const response = await fetch(service + '/connections/' + path, {
    method: data ? 'POST' : 'GET',
    headers: {
      ...(data && { 'Content-Type': 'application/json' }),
      ...(native && { 'X-Nitka-Client': 'ios' }),
      ...(pairing && { Authorization: 'Nitka ' + pairing.request + '.' + pairing.pin }),
    },
    body: data ? JSON.stringify(data) : undefined,
    credentials: native ? 'omit' : 'include',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(30_000),
  })
  if (path === 'consent' && response.status === 410) {
    throw new LinkingError('This request expired or was replaced. Start sign-in again and use the newest tab.')
  }
  if (path === 'alerts' && [400, 403, 404].includes(response.status)) {
    throw new LinkingError('Assistant alerts are unavailable. Check your connection and connector version.')
  }
  if (path === 'alerts' && response.status === 503 && (await response.json()).error === 'push_unavailable') {
    throw new LinkingError('Assistant alerts aren’t configured on the connector yet.')
  }
  if (!response.ok) throw new Error('Connection request failed')
  return response.json()
}

function checkRedirect(consent: Consent, redirect?: string) {
  if (!redirect) throw new LinkingError('Missing return address. Restart sign-in.')
  const target = redirect.split('?', 1)[0]
  const valid = consent.name === 'Desktop app'
    ? isDesktopCallback(target)
    : target === providers[consent.name].callback || (consent.name === 'ChatGPT' && target === nitkaPluginClient.callback)
  if (!valid || !redirect.includes('?')) throw new LinkingError('Nitka blocked an unexpected return address. Start sign-in again from your assistant.')
}

export async function getConsent(pairing?: Pairing) {
  const consent = await request<Consent>('consent', undefined, pairing)
  if (consent.redirect) checkRedirect(consent, consent.redirect)
  return consent
}

export async function decide(store: ProfileStore, consent: Consent, allow: boolean, pairing?: Pairing) {
  const { redirect, connection, returnToBrowser } = await request<{ redirect?: string; connection?: Connection; returnToBrowser?: boolean }>('consent', {
    request: consent.request, allow, ...(allow && { secret: store.secret }),
  }, pairing)
  if (pairing) {
    if (!returnToBrowser || redirect) throw new LinkingError('Unexpected iPhone response. Restart sign-in.')
  } else checkRedirect(consent, redirect)
  if (allow) {
    if (!connection?.revokeKey || !connection.id || connection.name !== consent.name) throw new Error('Missing connection')
    try {
      await store.setConnections([...store.connections, connection])
    } catch {
      await revoke(connection).catch(() => {})
      throw new LinkingError('Couldn’t save the connection on this device. Reopen Nitka and start sign-in again.')
    }
    if (pairing) await request('confirm', { request: consent.request, revokeKey: connection.revokeKey }, pairing)
  }
  return redirect ?? ''
}

export async function checkStatus({ id, revokeKey }: Connection) {
  const result = await request<{ status: Status }>('status', { id, revokeKey })
  return result.status
}

export function registerAlerts(installation: string, token: string | null, links: Connection[]) {
  return request<{ enabled: boolean; pending?: boolean }>('alerts', {
    installation, token, connections: links.map(({ id, revokeKey }) => ({ id, revokeKey })),
  })
}

export async function revoke({ id, revokeKey }: Connection) {
  const result = await request<{ status: Status }>('disconnect', { id, revokeKey })
  if (result.status !== 'disconnected') throw new Error('Access may still be active')
}

export async function disconnect(store: ProfileStore, link: Connection) {
  await revoke(link)
  await store.setConnections(store.connections.filter(entry => entry.id !== link.id))
}
