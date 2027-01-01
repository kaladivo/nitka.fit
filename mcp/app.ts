import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { HTTPException } from 'hono/http-exception'
import { emptyRecord, type FitnessRecord } from '../shared/types.ts'
import type { withRecord } from '../sync/server.ts'
import { oauth } from './oauth.ts'
import { assistantPush } from './push.ts'
import { registerTools } from './tools.ts'
import { hash, issuer, resource, scope, type Vault } from './vault.ts'

function challenge(invalid = true) {
  const metadata = issuer + '/.well-known/oauth-protected-resource/mcp'
  const value = `Bearer resource_metadata="${metadata}", scope="${scope}"` + (invalid ? ', error="invalid_token"' : '')
  return Response.json({ error: 'unauthorized' }, { status: 401, headers: { 'WWW-Authenticate': value } })
}

async function respond(request: Request, parsedBody: unknown, record: FitnessRecord) {
  const server = new McpServer({ name: 'nitka', title: 'Nitka', version: '1.0.0' })
  registerTools(server, record)
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  })
  try {
    await server.connect(transport)
    return await transport.handleRequest(request, { parsedBody })
  } finally {
    await server.close()
  }
}

export function createApp(vault: Vault, run: typeof withRecord, push = assistantPush(vault)) {
  const app = new Hono()
  app.onError((error, c) => {
    if (error instanceof HTTPException) return error.getResponse()
    if (error instanceof SyntaxError) return c.json({ error: 'invalid_request' }, 400)
    return c.json({ error: 'server_error' }, 500)
  })
  app.use('*', async (c, next) => {
    await next()
    c.res.headers.set('Cache-Control', 'no-store')
    c.res.headers.set('Referrer-Policy', 'no-referrer')
    c.res.headers.set('X-Content-Type-Options', 'nosniff')
    c.res.headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
  })
  app.use('*', async (c, next) => {
    const host = new URL(c.req.url).hostname
    if (host !== 'mcp.nitka.fit' && host !== '127.0.0.1' && host !== 'localhost') return c.body(null, 403)
    if (c.req.method !== 'POST' || c.req.path === '/mcp') return next()
    const expected = ['/token', '/revoke'].includes(c.req.path) ? 'application/x-www-form-urlencoded' : 'application/json'
    if (c.req.header('Content-Type')?.split(';')[0].trim().toLowerCase() !== expected) {
      return c.json({ error: 'invalid_request' }, 415)
    }
    return next()
  })
  app.get('/health', c => c.json({ ok: true }))
  const large = bodyLimit({ maxSize: 1024 * 1024 })
  const small = bodyLimit({ maxSize: 16 * 1024 })
  app.post('*', (c, next) => (c.req.path === '/mcp' ? large : small)(c, next))

  // Serialize edits across assistants sharing a record. Disconnect waits only for that connection's outstanding work.
  const owners = new Map<string, Promise<void>>()
  const active = new Map<string, Promise<void>>()
  let outstanding = 0
  app.route('/', oauth(vault, async id => { await active.get(id) }, push))

  app.all('/mcp', async c => {
    const origin = c.req.header('Origin')
    if (origin && origin !== issuer) return c.json({ error: 'forbidden' }, 403)
    const authorization = c.req.header('Authorization')
    const token = /^Bearer ([a-z0-9_-]{43})$/i.exec(authorization ?? '')?.[1]
    const connection = token && vault.lookup(token)
    if (!connection) return challenge(!!authorization)
    if (c.req.method !== 'POST') return c.body(null, 405, { Allow: 'POST' })
    if (c.req.header('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return c.json({ error: 'invalid_request' }, 415)
    }
    const body = await c.req.json<unknown>()
    if (!vault.connection(connection.id)) return challenge()
    if (!body || typeof body !== 'object' || Array.isArray(body)) return c.json({ error: 'invalid_request' }, 400)
    const headers = new Headers()
    for (const header of ['Accept', 'Content-Type', 'MCP-Protocol-Version']) {
      const value = c.req.header(header)
      if (value) headers.set(header, value)
    }
    const request = new Request(resource, { method: 'POST', headers })
    const params = 'params' in body && body.params
    const catalog = params && typeof params === 'object' && 'name' in params && params.name === 'searchExercises'
    if (!('method' in body) || body.method !== 'tools/call' || catalog) return respond(request, body, emptyRecord())

    const { id, secret } = connection
    const owner = hash(secret)
    if (outstanding >= 16) return c.json({ error: 'busy' }, 429, { 'Retry-After': '5' })
    outstanding++
    const work = (owners.get(owner) ?? Promise.resolve()).then(async () => {
      if (!vault.connection(id)) return challenge()
      try {
        const response = await run(secret, async record => {
          if (!vault.connection(id)) return challenge()
          const result = await respond(request, body, record)
          if (!vault.connection(id)) throw new Error('Revoked')
          return result
        }, { actor: id, onChange: event => push.changed(id, event) })
        return vault.connection(id) ? response : challenge()
      } catch {
        return vault.connection(id) ? c.json({ error: 'sync_unavailable' }, 503) : challenge()
      }
    })
    const done = work.then(() => {}, () => {})
    owners.set(owner, done)
    active.set(id, done)
    try {
      return await work
    } finally {
      outstanding--
      if (owners.get(owner) === done) owners.delete(owner)
      if (active.get(id) === done) active.delete(id)
    }
  })
  return app
}
