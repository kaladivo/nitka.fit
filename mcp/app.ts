import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { CallToolRequestSchema, JSONRPCRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { HTTPException } from 'hono/http-exception'
import { emptyRecord, type FitnessRecord } from '../shared/types.ts'
import type { withRecord } from '../sync/server.ts'
import { oauth } from './oauth.ts'
import { registerTools } from './tools.ts'
import { hash, issuer, resource, scope, type Vault } from './vault.ts'

const toolCall = JSONRPCRequestSchema.extend(CallToolRequestSchema.shape)
const bearer = `Bearer resource_metadata="${issuer}/.well-known/oauth-protected-resource/mcp", scope="${scope}"`
const invalidToken = bearer + ', error="invalid_token"'

function challenge(body: unknown, invalid = true) {
  const init = { status: 401, headers: { 'WWW-Authenticate': invalid ? invalidToken : bearer } }
  const call = toolCall.safeParse(body)
  if (!call.success) return Response.json({ error: 'unauthorized' }, init)
  const text = 'Connect Nitka to access your fitness record.'
  return Response.json({
    jsonrpc: '2.0', id: call.data.id,
    result: {
      isError: true, content: [{ type: 'text', text }],
      _meta: { 'mcp/www_authenticate': [`${invalidToken}, error_description="${text}"`] },
    },
  }, init)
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

export function createApp(vault: Vault, run: typeof withRecord) {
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
  app.route('/', oauth(vault, async id => { await active.get(id) }))

  app.all('/mcp', async c => {
    const origin = c.req.header('Origin')
    if (origin && origin !== issuer) return c.json({ error: 'forbidden' }, 403)
    const authorization = c.req.header('Authorization')
    const token = /^Bearer ([a-z0-9_-]{43})$/i.exec(authorization ?? '')?.[1]
    const connection = token && vault.lookup(token)
    const json = c.req.header('Content-Type')?.split(';')[0].trim().toLowerCase() === 'application/json'
    if (!connection) {
      const body = c.req.method === 'POST' && json ? await c.req.json<unknown>().catch(() => undefined) : undefined
      return challenge(body, !!authorization)
    }
    if (c.req.method !== 'POST') return c.body(null, 405, { Allow: 'POST' })
    if (!json) return c.json({ error: 'invalid_request' }, 415)
    const body = await c.req.json<unknown>()
    if (!vault.connection(connection.id)) return challenge(body)
    if (!body || typeof body !== 'object' || Array.isArray(body)) return c.json({ error: 'invalid_request' }, 400)
    const headers = new Headers()
    for (const header of ['Accept', 'Content-Type', 'MCP-Protocol-Version']) {
      const value = c.req.header(header)
      if (value) headers.set(header, value)
    }
    const request = new Request(resource, { method: 'POST', headers })
    if (!('method' in body) || body.method !== 'tools/call') return respond(request, body, emptyRecord())

    const { id, secret } = connection
    const owner = hash(secret)
    if (outstanding >= 16) return c.json({ error: 'busy' }, 429, { 'Retry-After': '5' })
    outstanding++
    const work = (owners.get(owner) ?? Promise.resolve()).then(async () => {
      if (!vault.connection(id)) return challenge(body)
      try {
        const response = await run(secret, async record => {
          if (!vault.connection(id)) return challenge(body)
          const result = await respond(request, body, record)
          if (!vault.connection(id)) throw new Error('Revoked')
          return result
        })
        return vault.connection(id) ? response : challenge(body)
      } catch {
        return vault.connection(id) ? c.json({ error: 'sync_unavailable' }, 503) : challenge(body)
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
