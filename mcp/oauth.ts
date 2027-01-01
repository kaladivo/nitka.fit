import { randomInt, timingSafeEqual } from 'node:crypto'
import { type Context, Hono } from 'hono'
import { getCookie, setCookie } from 'hono/cookie'
import { cors } from 'hono/cors'
import { z } from 'zod'
import type { Connection } from '../shared/types.ts'
import { chatGPTCallback, chatGPTPublicClientId, isDesktopCallback, nitkaPluginClient } from '../shared/chatgpt.ts'
import { assistants, desktopClient, verifyClient } from './cimd.ts'
import type { AssistantPush } from './push.ts'
import { hash, issuer, randomKey, resource, scope, seal, type Vault } from './vault.ts'

const tracker = 'https://app.nitka.fit'
const cookie = '__Host-nitka-approval'
const cookieOptions = { secure: true, httpOnly: true, sameSite: 'Lax', path: '/' } as const
function callbackOwner(redirect: string) {
  return assistants.find(assistant => assistant === desktopClient
    ? isDesktopCallback(redirect)
    : assistant.callback === redirect)
}
const methods = ['none', 'client_secret_post', 'client_secret_basic'] as const
const key = z.string().regex(/^[A-Za-z0-9_-]{43}$/)
const ownerSecret = key.refine(value => Buffer.from(value, 'base64url').toString('base64url') === value)
const registration = z.object({
  redirect_uris: z.tuple([z.string()]),
  token_endpoint_auth_method: z.enum(methods).default('client_secret_basic'),
  grant_types: z.array(z.string()).refine(values => values.includes('authorization_code')).optional(),
  response_types: z.array(z.string()).refine(values => values.includes('code')).optional(),
})
const consent = z.discriminatedUnion('allow', [
  z.strictObject({ request: key, allow: z.literal(false) }),
  z.strictObject({ request: key, allow: z.literal(true), secret: ownerSecret }),
])
const confirmation = z.strictObject({ request: key, revokeKey: key })
const management = z.strictObject({ id: key, revokeKey: key })
const alerts = z.strictObject({
  installation: z.uuid(),
  token: z.string().max(512).regex(/^(?:Expo|Exponent)PushToken\[[\w-]+\]$/).nullable(),
  connections: z.array(management).max(64),
})

type Approval = { client: string; redirect: string; challenge: string; name: string; state: string | null; pin?: string; failures: number }
type Grant = Pick<Approval, 'client' | 'redirect' | 'challenge'> & { revokeHash: string; sealed: Uint8Array }

class Pending<T> {
  private entries = new Map<string, { value: T; expires: number }>()

  put(id: string, value: T, seconds: number) {
    if (this.entries.size >= 4096) return false
    this.entries.set(id, { value, expires: Date.now() + seconds * 1000 })
    setTimeout(() => this.entries.delete(id), seconds * 1000).unref()
    return true
  }

  get(id: string) {
    const entry = this.entries.get(id)
    return entry && entry.expires > Date.now() ? entry.value : undefined
  }

  delete(id: string) {
    this.entries.delete(id)
  }
}

function matches(value: string, expected: unknown) {
  return typeof expected === 'string' && expected.length === 43 &&
    timingSafeEqual(Buffer.from(hash(value)), Buffer.from(expected))
}

function authenticate(vault: Vault, params: URLSearchParams, header?: string) {
  if (params.has('client_assertion') || params.has('client_assertion_type')) return
  let id = params.get('client_id')
  let secret = params.get('client_secret')
  let method = secret ? 'client_secret_post' : 'none'
  if (header) {
    if (!/^Basic [a-zA-Z0-9+/]+=*$/i.test(header) || secret !== null) return
    const [username, password, extra] = Buffer.from(header.slice(6), 'base64').toString().split(':')
    if (extra !== undefined || (id && id !== username)) return
    id = username
    secret = password
    method = 'client_secret_basic'
  }
  if (!id) return
  const client = vault.client(id)
  if (client?.method !== method) return
  if (method === 'none' || (secret && matches(secret, client.secret_hash))) return id
}

function unique(params: URLSearchParams) {
  return new Set(params.keys()).size === params.size
}

function callback(redirect: string, state: string | null, result: { code: string } | { error: string }) {
  const params = new URLSearchParams({ ...result, iss: issuer })
  if (state !== null) params.set('state', state)
  return redirect + '?' + params
}

function approvalId(c: Context) {
  return hash(getCookie(c, cookie) ?? '')
}

export function oauth(vault: Vault, drain: (id: string) => Promise<void>, push: AssistantPush) {
  vault.rememberPublicClient(chatGPTPublicClientId, chatGPTCallback)
  const app = new Hono()
  const approvals = new Pending<Approval>()
  const callbacks = new Pending<{ name: string; redirect: string; waitingFor?: string }>()
  const grants = new Pending<Grant>()
  const attempts = new Map<string, number>()
  let minute = 0

  app.use('*', async (c, next) => {
    if (c.req.path !== '/register' && c.req.path !== '/authorize') return next()
    const window = Math.floor(Date.now() / 60_000)
    if (minute !== window) {
      minute = window
      attempts.clear()
    }
    // The local reverse proxy appends the observed peer address.
    const peer = c.req.header('X-Forwarded-For')?.split(',').at(-1)?.trim() ?? 'local'
    const count = attempts.get(peer) ?? 0
    if (count >= 60 || attempts.size >= 4096) {
      return c.json({ error: 'temporarily_unavailable' }, 429, { 'Retry-After': '60' })
    }
    attempts.set(peer, count + 1)
    return next()
  })

  app.get('/.well-known/oauth-authorization-server', c => c.json({
    issuer,
    authorization_endpoint: issuer + '/authorize',
    registration_endpoint: issuer + '/register',
    client_id_metadata_document_supported: true,
    token_endpoint: issuer + '/token',
    revocation_endpoint: issuer + '/revoke',
    authorization_response_iss_parameter_supported: true,
    token_endpoint_auth_methods_supported: methods,
    revocation_endpoint_auth_methods_supported: methods,
    scopes_supported: [scope],
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code'],
    code_challenge_methods_supported: ['S256'],
  }))

  for (const suffix of ['', '/mcp']) {
    app.get('/.well-known/oauth-protected-resource' + suffix, c => c.json({
      resource, resource_name: 'Nitka', scopes_supported: [scope],
      authorization_servers: [issuer], bearer_methods_supported: ['header'],
    }))
  }

  app.post('/register', async c => {
    const parsed = registration.safeParse(await c.req.json<unknown>())
    if (!parsed.success) return c.json({ error: 'invalid_client_metadata' }, 400)
    const { redirect_uris, token_endpoint_auth_method } = parsed.data
    const owner = callbackOwner(redirect_uris[0])
    if (!owner || owner === nitkaPluginClient) return c.json({ error: 'invalid_redirect_uri' }, 400)
    if (owner === desktopClient && token_endpoint_auth_method !== 'none') return c.json({ error: 'invalid_client_metadata' }, 400)
    return c.json({
      ...vault.register(redirect_uris[0], token_endpoint_auth_method),
      client_id_issued_at: Math.floor(Date.now() / 1000),
      redirect_uris, client_name: owner.name, token_endpoint_auth_method, scope,
      grant_types: ['authorization_code'], response_types: ['code'],
    }, 201)
  })

  app.get('/authorize', async c => {
    const params = new URL(c.req.url).searchParams
    const client = params.get('client_id') ?? ''
    const redirect = params.get('redirect_uri') ?? ''
    const owner = callbackOwner(redirect)
    if (!unique(params) || !owner) return c.json({ error: 'invalid_request' }, 400)
    const { name } = owner
    const assistant = assistants.find(entry => entry.id === client)
    if (assistant) {
      if (owner !== assistant || !await verifyClient(assistant)) {
        return c.json({ error: 'invalid_client_metadata' }, 400)
      }
      vault.rememberPublicClient(assistant.id, assistant.callback)
    } else if (vault.client(client)?.redirect !== redirect) {
      return c.json({ error: 'invalid_request' }, 400)
    }
    const state = params.get('state')
    if (state && state.length > 2048) return c.json({ error: 'invalid_request' }, 400)
    const fail = (error: string) => c.redirect(callback(redirect, state, { error }))
    if (params.get('response_type') !== 'code') return fail('unsupported_response_type')
    const requestedScope = params.get('scope')
    if (requestedScope && requestedScope !== scope) return fail('invalid_scope')
    if (params.has('resource') && params.get('resource') !== resource) return fail('invalid_target')
    const challenge = params.get('code_challenge')
    if (!challenge || !key.safeParse(challenge).success || params.get('code_challenge_method') !== 'S256') {
      return fail('invalid_request')
    }
    const session = randomKey()
    const pin = owner === desktopClient ? undefined : String(randomInt(10000000, 100000000))
    callbacks.delete(approvalId(c))
    approvals.delete(approvalId(c))
    if (!approvals.put(hash(session), { client, redirect, challenge, name, state, pin, failures: 0 }, 600)) return fail('temporarily_unavailable')
    setCookie(c, cookie, session, { ...cookieOptions, maxAge: 600 })
    return c.redirect(tracker + '/approve')
  })

  app.use('/connections/*', async (c, next) => {
    if (!c.req.header('Origin') && c.req.header('X-Nitka-Client') === 'ios' && !c.req.header('Cookie')) return next()
    if (c.req.header('Origin') !== tracker) return c.json({ error: 'forbidden' }, 403)
    return next()
  }, cors({ origin: tracker, credentials: true, allowMethods: ['GET', 'POST'], allowHeaders: ['Content-Type'] }))

  function consentId(c: Context) {
    if (c.req.header('Origin') === tracker) return approvalId(c)
    const match = /^Nitka ([a-zA-Z0-9_-]{43})\.(\d{8})$/.exec(c.req.header('Authorization') ?? '')
    if (!match) return ''
    const [, id, pin] = match
    const approval = approvals.get(id)
    if (!approval?.pin || approval.failures >= 5) return ''
    if (timingSafeEqual(Buffer.from(pin), Buffer.from(approval.pin))) return id
    approval.failures++
    return ''
  }

  app.get('/connections/consent', c => {
    const request = consentId(c)
    const result = callbacks.get(request)
    if (result && !result.waitingFor && c.req.header('Origin') === tracker) {
      return c.json({ request, name: result.name, redirect: result.redirect })
    }
    const approval = approvals.get(request)
    if (!approval) return c.json({ error: 'expired' }, 410)
    return c.json({ request, name: approval.name, pin: c.req.header('Origin') ? approval.pin : undefined })
  })

  app.post('/connections/consent', async c => {
    const parsed = consent.safeParse(await c.req.json<unknown>())
    if (!parsed.success) return c.json({ error: 'invalid_request' }, 400)
    const decision = parsed.data
    const request = consentId(c)
    const approval = approvals.get(request)
    if (!approval || request !== decision.request) return c.json({ error: 'expired' }, 410)
    approvals.delete(request)
    const { client, challenge, redirect, state, name } = approval
    function finish(target: string, connection?: Connection) {
      if (c.req.header('Origin') === tracker) {
        setCookie(c, cookie, '', { ...cookieOptions, maxAge: 0 })
        return c.json({ redirect: target, connection })
      }
      // Only the browser that started OAuth can resume its callback.
      if (!callbacks.put(request, { name, redirect: target, waitingFor: connection?.id }, 120)) {
        if (connection) grants.delete(connection.id)
        return c.json({ error: 'temporarily_unavailable' }, 503)
      }
      return c.json({ returnToBrowser: true, connection })
    }
    if (!decision.allow) return finish(callback(redirect, state, { error: 'access_denied' }))

    // A code can only be redeemed once, during this process's lifetime. Nothing is written to disk until PKCE succeeds.
    const code = randomKey()
    const id = hash(code)
    const revokeKey = randomKey()
    const grant = { client, challenge, redirect, revokeHash: hash(revokeKey), sealed: seal(decision.secret, code, id) }
    if (!grants.put(id, grant, 120)) return c.json({ error: 'temporarily_unavailable' }, 503)
    return finish(callback(redirect, state, { code }), { id, name, revokeKey, createdAt: new Date().toISOString() })
  })

  // A dropped approval response must never leave the browser with a grant the phone can't revoke.
  app.post('/connections/confirm', async c => {
    const parsed = confirmation.safeParse(await c.req.json<unknown>())
    if (!parsed.success) return c.json({ error: 'invalid_request' }, 400)
    const result = callbacks.get(parsed.data.request)
    if (!result?.waitingFor || !matches(parsed.data.revokeKey, grants.get(result.waitingFor)?.revokeHash)) {
      return c.json({ error: 'expired' }, 410)
    }
    delete result.waitingFor
    return c.json({ returnToBrowser: true })
  })

  app.post('/connections/alerts', async c => {
    const parsed = alerts.safeParse(await c.req.json<unknown>())
    if (!parsed.success) return c.json({ error: 'invalid_request' }, 400)
    const { installation, token, connections } = parsed.data
    if (!token) {
      push.register(installation, null, [])
      return c.json({ enabled: false })
    }
    if (!push.configured) return c.json({ error: 'push_unavailable' }, 503)
    const ids: string[] = []
    for (const { id, revokeKey } of connections) {
      const link = vault.connection(id)
      if (!link) continue
      if (!matches(revokeKey, link.revoke_hash)) return c.json({ error: 'forbidden' }, 403)
      ids.push(id)
    }
    if (ids.length) push.register(installation, token, ids)
    return c.json({ enabled: ids.length > 0, pending: connections.some(link => !!grants.get(link.id)) })
  })

  app.post('/connections/:action', async c => {
    const action = c.req.param('action')
    if (action !== 'status' && action !== 'disconnect') return c.notFound()
    const parsed = management.safeParse(await c.req.json<unknown>())
    if (!parsed.success) return c.json({ error: 'invalid_request' }, 400)
    const { id, revokeKey } = parsed.data
    const pending = grants.get(id)
    const stored = vault.connection(id)
    if ((pending || stored) && !matches(revokeKey, pending?.revokeHash ?? stored?.revoke_hash)) {
      return c.json({ error: 'forbidden' }, 403)
    }
    if (action === 'status') return c.json({ status: pending ? 'pending' : stored ? 'active' : 'disconnected' })
    grants.delete(id)
    vault.revoke(id)
    await drain(id)
    return c.json({ status: 'disconnected' })
  })

  for (const path of ['/token', '/revoke']) {
    app.post(path, async c => {
      const params = new URLSearchParams(await c.req.text())
      if (!unique(params)) return c.json({ error: 'invalid_request' }, 400)
      const client = authenticate(vault, params, c.req.header('Authorization'))
      if (!client) {
        c.header('WWW-Authenticate', 'Basic realm="Nitka"')
        return c.json({ error: 'invalid_client' }, 401)
      }
      if (path === '/revoke') {
        const token = params.get('token')
        if (!token) return c.json({ error: 'invalid_request' }, 400)
        const id = vault.revokeToken(token, client)
        if (id) await drain(id)
        return c.body(null)
      }
      if (params.get('grant_type') !== 'authorization_code') return c.json({ error: 'unsupported_grant_type' }, 400)
      if (params.has('resource') && params.get('resource') !== resource) return c.json({ error: 'invalid_target' }, 400)
      const code = params.get('code') ?? ''
      const verifier = params.get('code_verifier') ?? ''
      const id = hash(code)
      const grant = grants.get(id)
      if (!grant || grant.client !== client || grant.redirect !== params.get('redirect_uri') ||
          !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier) || !matches(verifier, grant.challenge)) {
        return c.json({ error: 'invalid_grant' }, 400)
      }
      grants.delete(id)
      const access_token = vault.activate(id, client, grant.revokeHash, grant.sealed, code)
      return c.json({ access_token, token_type: 'Bearer', scope })
    })
  }
  return app
}
