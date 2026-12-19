import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { getRequestListener } from '@hono/node-server'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { UnauthorizedError, type OAuthClientProvider } from '@modelcontextprotocol/sdk/client/auth.js'
import { StreamableHTTPClientTransport, StreamableHTTPError } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { OAuthClientInformationMixed, OAuthTokens } from '@modelcontextprotocol/sdk/shared/auth.js'
import { chatGPTPublicClientId } from '../shared/chatgpt.ts'
import { emptyRecord, type Connection, type ProfileStore } from '../shared/types.ts'
import type { withRecord } from '../sync/server.ts'
import { checkStatus, decide, disconnect, getConsent, providers, type Consent } from '../tracker/src/connections/api.ts'
import { createApp } from './app.ts'
import { hash, issuer, randomKey, resource, Vault } from './vault.ts'

const tracker = 'https://app.nitka.fit'
const claudeClient = {
  client_id: 'https://claude.ai/oauth/mcp-oauth-client-metadata', client_name: 'Claude',
  redirect_uris: [providers.Claude.callback], grant_types: ['authorization_code', 'refresh_token'],
  response_types: ['code'], token_endpoint_auth_method: 'none',
}
const desktop = {
  client_id: 'https://chatgpt.com/oauth/codex/client.json', client_name: 'Codex',
  redirect_uris: ['http://127.0.0.1/callback'], grant_types: ['authorization_code'],
  response_types: ['code'], token_endpoint_auth_method: 'none',
}
const chatGPT = {
  client_id: 'https://chatgpt.com/oauth/client.json', client_name: 'ChatGPT',
  redirect_uris: [providers.ChatGPT.callback], grant_types: ['authorization_code', 'refresh_token'],
  response_types: ['code'], token_endpoint_auth_method: 'private_key_jwt',
  token_endpoint_auth_methods_supported: ['none', 'private_key_jwt'],
}
const nitkaPlugin = {
  ...chatGPT,
  client_id: 'https://chatgpt.com/oauth/ZnnMLl7nWpaY/client.json',
  redirect_uris: ['https://chatgpt.com/connector/oauth/ZnnMLl7nWpaY'],
}
const client = () => new Client({ name: 'nitka-integration-test', version: '1' })

async function fixture(t: TestContext, run?: typeof withRecord) {
  const dir = mkdtempSync(join(tmpdir(), 'nitka-'))
  const path = join(dir, 'connections.sqlite')
  const record = emptyRecord()
  const store: ProfileStore & { connections: Connection[] } = {
    secret: randomKey(), viewerKey: randomKey(), recoverySecret: randomKey(), accountId: randomKey(), connections: [],
    async setConnections(links) { store.connections = links },
    subscribe() { return () => {} }, snapshot: () => record,
    deleted: false, async deleteAccount() {},
    async save() {}, async close() {}, async logout() {}, onLogout() { return () => {} },
  }
  const memory: typeof withRecord = async (secret, callback) => {
    assert.ok(secret === store.secret)
    const draft = structuredClone(record)
    const result = await callback(draft)
    Object.assign(record, draft)
    return result
  }
  let vault = new Vault(path)
  let app = createApp(vault, run ?? memory)
  const server = createServer(getRequestListener(req => app.fetch(req)))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
    vault.db.close()
    rmSync(dir, { recursive: true })
  })
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const local = 'http://127.0.0.1:' + address.port
  const send = globalThis.fetch
  const request = (input: string | URL, init?: RequestInit) => {
    const url = new URL(input, issuer)
    assert.equal(url.origin, issuer)
    return send(local + url.pathname + url.search, { ...init, redirect: 'manual' })
  }
  let cookie = ''
  const metadata = t.mock.fn((input: string, init: RequestInit) => {
    const document = [chatGPT, nitkaPlugin, claudeClient, desktop].find(item => item.client_id === input)
    assert.ok(document)
    assert.equal(init.redirect, 'error')
    assert.ok(init.signal)
    return Response.json(document)
  })
  t.mock.method(globalThis, 'fetch', (input: string, init: RequestInit) => {
    if (!input.startsWith(issuer)) return Promise.resolve(metadata(input, init))
    const native = new Headers(init.headers).get('X-Nitka-Client') === 'ios'
    assert.equal(init.credentials, native ? 'omit' : 'include')
    assert.equal(init.redirect, 'error')
    assert.ok(!String(init.body).includes(store.recoverySecret))
    return request(input, native ? init : { ...init, headers: { ...init.headers, cookie, origin: tracker } })
  })

  async function begin(name: Consent['name'], method = 'none', clientMetadataUrl?: string, registeredId?: string) {
    const redirectUrl = clientMetadataUrl === nitkaPlugin.client_id ? nitkaPlugin.redirect_uris[0]
      : name === 'Desktop app' ? 'http://127.0.0.1:53494/callback' : providers[name].callback
    let info: OAuthClientInformationMixed | undefined = registeredId ? { client_id: registeredId } : undefined
    let tokens: OAuthTokens | undefined
    let verifier = ''
    let authorization = new URL(issuer)
    const state = randomKey()
    const authProvider: OAuthClientProvider = {
      redirectUrl, clientMetadataUrl,
      clientMetadata: {
        client_name: 'Untrusted display name', redirect_uris: [redirectUrl], token_endpoint_auth_method: method,
        grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'],
      },
      state: () => state,
      clientInformation: () => info,
      saveClientInformation: value => { info = value },
      tokens: () => tokens,
      saveTokens: value => { tokens = value },
      redirectToAuthorization: url => { authorization = url },
      saveCodeVerifier: value => { verifier = value },
      codeVerifier: () => verifier,
    }
    const transport = () => new StreamableHTTPClientTransport(new URL(resource), { fetch: request, authProvider })
    const unauthenticated = transport()
    await assert.rejects(client().connect(unauthenticated), UnauthorizedError)
    assert.equal(authorization.pathname, '/authorize')
    assert.equal(authorization.searchParams.get('resource'), resource)
    assert.equal(authorization.searchParams.get('code_challenge'), hash(verifier))
    const result = await request(authorization)
    assert.equal(result.headers.get('location'), tracker + '/approve')
    const setCookie = result.headers.get('set-cookie') ?? ''
    assert.ok(setCookie.includes('HttpOnly') && setCookie.includes('Secure') && setCookie.includes('SameSite=Lax'))
    cookie = setCookie.split(';')[0]
    const consent = await getConsent()
    assert.equal(consent.name, name)
    const approve = async (allow = true) => {
      const url = new URL(await decide(store, consent, allow))
      assert.equal(url.origin + url.pathname, redirectUrl)
      assert.ok(url.searchParams.get('state') === state)
      assert.equal(url.searchParams.get('iss'), issuer)
      assert.ok(!url.href.includes(store.secret))
      return url
    }
    const connect = async () => {
      const sdk = client()
      await sdk.connect(transport())
      t.after(() => sdk.close())
      return sdk
    }
    const finish = async (code: string) => {
      await unauthenticated.finishAuth(code)
      await unauthenticated.close()
      return connect()
    }
    return { consent, approve, authorization, cookie, finish, connect, verifier, info: authProvider.clientInformation, tokens: authProvider.tokens }
  }

  return {
    store, record, request, begin, path, metadata,
    get vault() { return vault },
    restart() {
      vault.db.close()
      vault = new Vault(path)
      app = createApp(vault, run ?? memory)
    },
  }
}

test('desktop CIMD and public DCR bind the exact temporary port to consent and PKCE', async t => {
  const f = await fixture(t)
  for (const id of [desktop.client_id, undefined]) {
    const a = await f.begin('Desktop app', 'none', id)
    const wrong = new URL(a.authorization)
    wrong.searchParams.set('redirect_uri', providers.ChatGPT.callback)
    assert.equal((await f.request(wrong)).status, 400)
    if (!id) {
      wrong.searchParams.set('redirect_uri', 'http://127.0.0.1:53495/callback')
      assert.equal((await f.request(wrong)).status, 400)
    }
    const callback = await a.approve()
    const code = callback.searchParams.get('code')!
    const body = new URLSearchParams({
      client_id: a.authorization.searchParams.get('client_id')!, grant_type: 'authorization_code',
      code, code_verifier: a.verifier, redirect_uri: 'http://127.0.0.1:53495/callback',
    })
    assert.equal((await f.request('/token', { method: 'POST', body })).status, 400)
    const sdk = await a.finish(code)
    assert.ok((await sdk.listTools()).tools.some(tool => tool.name === 'getGoals'))
    const link = f.store.connections.at(-1)!
    assert.equal(link.name, 'Desktop app')
    await disconnect(f.store, link)
    assert.equal(await checkStatus(link), 'disconnected')
  }
})

test('a failed connection save stops the handoff and reports a device error', async t => {
  const f = await fixture(t)
  const a = await f.begin('Desktop app', 'none', desktop.client_id)
  f.store.setConnections = async () => { throw new Error('storage error') }
  await assert.rejects(a.approve(), /Couldn’t save the connection on this device/)
  assert.equal(f.store.connections.length, 0)
})

test('desktop redirects require a literal loopback address, valid port and exact path', async t => {
  const f = await fixture(t)
  for (const redirect_uri of [
    'http://127.0.0.1:0/callback', 'http://127.0.0.1:65536/callback', 'http://127.0.0.1/callback',
    'http://127.0.0.1:1234/callback?x', 'http://127.0.0.1:1234/callback#x', 'http://127.0.0.1:1234/other',
    'http://127.0.0.1:1234@evil.invalid/callback', 'http://127.0.0.1.evil.invalid:1234/callback',
    'http://127.0.0.2:1234/callback', 'http://0.0.0.0:1234/callback', 'http://localhost:1234/callback',
  ]) {
    const params = new URLSearchParams({
      client_id: desktop.client_id, redirect_uri, response_type: 'code', code_challenge_method: 'S256', code_challenge: randomKey(),
    })
    assert.equal((await f.request('/authorize?' + params)).status, 400)
    const registration = await f.request('/register', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ redirect_uris: [redirect_uri], token_endpoint_auth_method: 'none' }),
    })
    assert.equal(registration.status, 400)
  }
  assert.equal(f.metadata.mock.callCount(), 0)
})

test('ChatGPT manual client accepts a blank or omitted secret and still requires consent and PKCE', async t => {
  const f = await fixture(t)
  const client_id = chatGPTPublicClientId
  for (const blank of [true, false]) {
    const register = t.mock.method(f.vault, 'register')
    const a = await f.begin('ChatGPT', 'none', undefined, client_id)
    assert.equal(a.authorization.searchParams.get('client_id'), client_id)
    const wrong = new URL(a.authorization)
    wrong.searchParams.set('redirect_uri', providers.Claude.callback)
    assert.equal((await f.request(wrong)).status, 400)
    const code = (await a.approve()).searchParams.get('code')!
    const fields = {
      client_id, code, grant_type: 'authorization_code', code_verifier: a.verifier,
      redirect_uri: providers.ChatGPT.callback, resource, ...(blank ? { client_secret: '' } : {}),
    }
    const redeem = (extra: Record<string, string>, headers?: HeadersInit) => f.request('/token', {
      method: 'POST', headers, body: new URLSearchParams({ ...fields, ...extra }),
    })
    assert.equal((await redeem({ client_secret: 'invalid' })).status, 401)
    assert.equal((await redeem({}, { Authorization: 'Basic ' + Buffer.from(client_id + ':').toString('base64') })).status, 401)
    assert.equal((await redeem({ code_verifier: randomKey() })).status, 400)
    const response = await redeem({})
    assert.equal(response.status, 200)
    const { access_token: token } = await response.json()
    assert.ok(f.vault.lookup(token))
    assert.equal(register.mock.callCount(), 0)
    assert.equal(f.metadata.mock.callCount(), 0)
    f.restart()
    assert.ok(f.vault.lookup(token))
    const revoke = await f.request('/revoke', { method: 'POST', body: new URLSearchParams({ client_id, token }) })
    assert.equal(revoke.status, 200)
    assert.ok(!f.vault.lookup(token))
  }
})

test('ChatGPT uses CIMD without registration, enforces PKCE and can revoke after restart', async t => {
  const f = await fixture(t)
  const { client_id } = chatGPT
  const a = await f.begin('ChatGPT', 'none', client_id)
  assert.equal((await a.info())?.client_id, client_id)
  assert.equal(f.metadata.mock.callCount(), 1)
  const code = (await a.approve()).searchParams.get('code')!
  const fields = {
    client_id, code, grant_type: 'authorization_code', code_verifier: a.verifier,
    redirect_uri: providers.ChatGPT.callback, resource,
  }
  const redeem = (extra: Record<string, string>) => f.request('/token', {
    method: 'POST', body: new URLSearchParams({ ...fields, ...extra }),
  })
  assert.equal((await redeem({ client_secret: 'invalid' })).status, 401)
  assert.equal((await redeem({ client_assertion: 'invalid' })).status, 401)
  assert.equal((await redeem({ code_verifier: randomKey() })).status, 400)
  assert.equal((await redeem({ redirect_uri: providers.Claude.callback })).status, 400)
  assert.equal((await redeem({ resource: 'https://evil.invalid' })).status, 400)
  await a.finish(code)
  assert.equal((await redeem({})).status, 400)
  const token = (await a.tokens())!.access_token
  f.restart()
  await (await a.connect()).listTools()
  const revoke = await f.request('/revoke', { method: 'POST', body: new URLSearchParams({ client_id, token }) })
  assert.equal(revoke.status, 200)
  assert.ok(!f.vault.lookup(token))
  assert.equal(f.metadata.mock.callCount(), 1)
})

test('Nitka submission uses only its assigned ChatGPT client and callback for consent and discovery', async t => {
  const f = await fixture(t)
  const a = await f.begin('ChatGPT', 'none', nitkaPlugin.client_id)
  const denied = await a.approve(false)
  assert.equal(denied.searchParams.get('error'), 'access_denied')
  for (const [field, value] of [
    ['client_id', chatGPT.client_id],
    ['redirect_uri', providers.ChatGPT.callback],
    ['redirect_uri', nitkaPlugin.redirect_uris[0] + '/other'],
  ]) {
    const wrong = new URL(a.authorization)
    wrong.searchParams.set(field, value)
    assert.equal((await f.request(wrong)).status, 400)
  }
  assert.equal(f.metadata.mock.callCount(), 1)
  const registration = await f.request('/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ redirect_uris: nitkaPlugin.redirect_uris }),
  })
  assert.equal(registration.status, 400)
  const b = await f.begin('ChatGPT', 'none', nitkaPlugin.client_id)
  const sdk = await b.finish((await b.approve()).searchParams.get('code')!)
  assert.ok((await sdk.listTools()).tools.some(tool => tool.name === 'getPlan'))
})

test('Claude automatic registration accepts its public CIMD and rejects a different provider callback', async t => {
  const f = await fixture(t)
  const a = await f.begin('Claude', 'none', claudeClient.client_id)
  assert.equal((await a.info())?.client_id, claudeClient.client_id)
  const wrong = new URL(a.authorization)
  wrong.searchParams.set('redirect_uri', providers.ChatGPT.callback)
  assert.equal((await f.request(wrong)).status, 400)
  const sdk = await a.finish((await a.approve()).searchParams.get('code')!)
  await sdk.listTools()
})

test('only the stable ChatGPT identity and callback trigger a ChatGPT metadata fetch', async t => {
  const f = await fixture(t)
  const { client_id } = chatGPT
  const params = {
    client_id, redirect_uri: providers.ChatGPT.callback, response_type: 'code',
    resource, code_challenge: randomKey(), code_challenge_method: 'S256',
  }
  const authorize = (extra: Partial<typeof params> = {}) => f.request('/authorize?' + new URLSearchParams({ ...params, ...extra }))
  for (const extra of [{ client_id: client_id + '?other' }, { client_id: 'https://evil.invalid/client.json' },
    { redirect_uri: providers.Claude.callback }, { redirect_uri: params.redirect_uri + '/other' }]) {
    assert.equal((await authorize(extra)).status, 400)
  }
  assert.equal(f.metadata.mock.callCount(), 0)
  assert.equal((await authorize()).status, 302)
  assert.equal((await authorize()).status, 302)
  for (const extra of [
    { client_id: client_id + '/other' }, { redirect_uris: [providers.Claude.callback] },
    { grant_types: ['refresh_token'] }, { response_types: [] }, { token_endpoint_auth_methods_supported: ['private_key_jwt'] },
    { token_endpoint_auth_methods_supported: undefined, token_endpoint_auth_method: 'private_key_jwt' },
    { token_endpoint_auth_methods_supported: ['private_key_jwt'], token_endpoint_auth_method: 'none' },
  ]) {
    f.metadata.mock.mockImplementationOnce(() => Response.json({ ...chatGPT, ...extra }))
    const response = await authorize()
    assert.equal(response.status, 400)
    assert.equal(response.headers.get('location'), null)
    assert.equal(response.headers.get('set-cookie'), null)
  }
  for (const fetch of [
    () => Response.redirect('https://evil.invalid'),
    () => Response.json(chatGPT, { status: 503 }),
    () => Response.json({ ...chatGPT, padding: 'x'.repeat(16_384) }),
    () => new Response('{', { headers: { 'Content-Type': 'application/json' } }),
    () => { throw new Error('timeout') },
  ]) {
    f.metadata.mock.mockImplementationOnce(fetch)
    assert.equal((await authorize()).status, 400)
  }
})

test('two SDK clients pair, write, survive restart and disconnect independently', async t => {
  const f = await fixture(t)
  const a = await f.begin('ChatGPT', 'client_secret_basic')
  const first = await a.approve()
  const chat = f.store.connections[0]
  assert.equal(await checkStatus(chat), 'pending')
  const code = first.searchParams.get('code')!
  const gpt = await a.finish(code)
  assert.equal(await checkStatus(chat), 'active')
  const b = await f.begin('Claude')
  const claude = await b.finish((await b.approve()).searchParams.get('code')!)
  const second = f.store.connections[1]
  assert.ok((await gpt.listTools()).tools.some(tool => tool.name === 'updateGoals'))
  const goals = 'Synthetic goal ' + randomKey()
  await gpt.callTool({ name: 'updateGoals', arguments: { content: goals } })
  assert.equal(f.record.goals, goals)
  const tokenA = (await a.tokens())!.access_token
  const tokenB = (await b.tokens())!.access_token
  assert.ok(tokenA !== tokenB)
  const clientSecret = (await a.info())!.client_secret!
  const db = readFileSync(f.path)
  for (const secret of [tokenA, tokenB, chat.revokeKey, second.revokeKey, clientSecret, code, f.store.secret, goals]) {
    assert.ok(!db.includes(secret))
  }
  assert.ok(db.includes(hash(tokenA)))
  assert.ok(!f.vault.lookup(hash(tokenA)))
  f.restart()
  assert.deepEqual((await (await a.connect()).callTool({ name: 'getGoals' })).content, [{ type: 'text', text: goals }])
  await assert.rejects(disconnect(f.store, { ...chat, revokeKey: second.revokeKey }))
  assert.equal(f.store.connections.length, 2)
  await disconnect(f.store, chat)
  assert.equal(await checkStatus(chat), 'disconnected')
  assert.equal(f.store.connections.length, 1)
  assert.ok(!f.vault.connection(chat.id))
  const rejected = await f.request('/mcp', { headers: { authorization: 'Bearer ' + tokenA } })
  assert.equal(rejected.status, 401)
  assert.match(rejected.headers.get('WWW-Authenticate') ?? '', /invalid_token/)
  assert.deepEqual((await claude.callTool({ name: 'getGoals' })).content, [{ type: 'text', text: goals }])
  const revoke = await f.request('/revoke', {
    method: 'POST', body: new URLSearchParams({ client_id: (await b.info())!.client_id, token: tokenB }),
  })
  assert.equal(revoke.status, 200)
  assert.equal(await checkStatus(second), 'disconnected')
  assert.ok(!f.vault.lookup(tokenB))
})

test('browser binding, trusted callback, explicit denial and PKCE prevent unauthorized grants', async t => {
  const f = await fixture(t)
  const preflight = await f.request('/connections/consent', {
    method: 'OPTIONS',
    headers: { origin: tracker, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' },
  })
  assert.equal(preflight.status, 204)
  assert.equal(preflight.headers.get('access-control-allow-origin'), tracker)
  assert.equal(preflight.headers.get('access-control-allow-credentials'), 'true')
  const invalid = await f.request('/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_name: 'Claude', redirect_uris: [providers.Claude.callback + '/other'] }),
  })
  assert.equal(invalid.status, 400)
  const a = await f.begin('Claude')
  const badOrigin = await f.request('/connections/consent', { headers: { origin: 'https://evil.invalid', cookie: a.cookie } })
  assert.equal(badOrigin.status, 403)
  assert.equal(badOrigin.headers.get('access-control-allow-origin'), null)
  const missing = await f.request('/connections/consent', { headers: { origin: tracker } })
  assert.equal(missing.status, 410)
  const wrong = new URL(a.authorization)
  wrong.searchParams.set('redirect_uri', providers.ChatGPT.callback)
  assert.equal((await f.request(wrong)).status, 400)
  for (const [field, value] of [['resource', 'https://evil.invalid'], ['code_challenge_method', 'plain'], ['scope', 'other']]) {
    const url = new URL(a.authorization)
    url.searchParams.set(field, value)
    const failure = new URL((await f.request(url)).headers.get('location')!)
    assert.ok(failure.searchParams.has('error'))
    assert.equal(failure.searchParams.get('iss'), issuer)
  }
  const b = await f.begin('ChatGPT')
  await assert.rejects(a.approve(), /expired or was replaced/)
  const denied = await b.approve(false)
  assert.equal(denied.searchParams.get('error'), 'access_denied')
  assert.ok(!denied.searchParams.has('code'))
  assert.equal(f.store.connections.length, 0)
  const c = await f.begin('ChatGPT')
  const code = (await c.approve()).searchParams.get('code')!
  await assert.rejects(c.approve(), /expired or was replaced/)
  const fields = {
    grant_type: 'authorization_code', code, client_id: (await c.info())!.client_id,
    redirect_uri: providers.ChatGPT.callback, resource, code_verifier: c.verifier,
  }
  const redeem = (extra: Partial<typeof fields>) => f.request('/token', {
    method: 'POST', body: new URLSearchParams({ ...fields, ...extra }),
  })
  for (const input of [{ code_verifier: randomKey() }, { redirect_uri: providers.Claude.callback },
    { client_id: (await b.info())!.client_id }, { resource: 'https://evil.invalid' }]) {
    assert.equal((await redeem(input)).status, 400)
  }
  assert.equal((await redeem({})).status, 200)
  assert.equal((await redeem({})).status, 400)
})

test('disconnect prevents in-flight tool execution, stops pending grants and waits for completion', async t => {
  const started = Promise.withResolvers<void>()
  const pending = Promise.withResolvers<void>()
  const record = emptyRecord()
  const f = await fixture(t, async (_, callback) => {
    started.resolve()
    await pending.promise
    return callback(record)
  })
  const a = await f.begin('Claude', 'client_secret_post')
  const sdk = await a.finish((await a.approve()).searchParams.get('code')!)
  const link = f.store.connections[0]
  const call = sdk.callTool({ name: 'updateProfile', arguments: { content: 'Must not be written' } })
  await started.promise
  const revoked = Promise.withResolvers<void>()
  const revoke = f.vault.revoke.bind(f.vault)
  t.mock.method(f.vault, 'revoke', (id: string) => {
    revoke(id)
    revoked.resolve()
  })
  const stop = disconnect(f.store, link)
  await revoked.promise
  assert.equal(f.store.connections.length, 1)
  pending.resolve()
  await assert.rejects(call)
  await stop
  assert.equal(record.profile, '')
  const b = await f.begin('ChatGPT')
  const code = (await b.approve()).searchParams.get('code')!
  await disconnect(f.store, f.store.connections[0])
  await assert.rejects(b.finish(code))
})

test('the HTTP boundary rejects invalid origins, oversized requests and credentials in the URL', async t => {
  const f = await fixture(t)
  const response = await f.request('/mcp', { method: 'POST' })
  assert.equal(response.status, 401)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.match(response.headers.get('www-authenticate') ?? '', /oauth-protected-resource\/mcp/)
  const origin = await f.request('/mcp', { headers: { origin: 'https://other.invalid' } })
  assert.equal(origin.status, 403)
  const oversized = await f.request('/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: 'x'.repeat(16_385),
  })
  assert.equal(oversized.status, 413)
  const malformed = await f.request('/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{',
  })
  assert.equal(malformed.status, 400)
  const a = await f.begin('Claude')
  await a.finish((await a.approve()).searchParams.get('code')!)
  const token = (await a.tokens())!.access_token
  assert.equal((await f.request('/mcp?access_token=invalid')).status, 401)
  const auth = { authorization: 'Bearer ' + token }
  assert.equal((await f.request('/mcp', { headers: auth })).status, 405)
  f.vault.db.exec('UPDATE connections SET credential = zeroblob(length(credential))')
  assert.equal((await f.request('/mcp', { headers: auth })).status, 401)
})

test('expired approvals and codes cannot authorize later access', async t => {
  const f = await fixture(t)
  const a = await f.begin('Claude')
  const clock = t.mock.method(Date, 'now', () => new Date().getTime() + 601_000)
  await assert.rejects(a.approve(), /expired or was replaced/)
  clock.mock.restore()
  const b = await f.begin('Claude')
  const code = (await b.approve()).searchParams.get('code')!
  t.mock.method(Date, 'now', () => new Date().getTime() + 121_000)
  await assert.rejects(b.finish(code))
  assert.equal(await checkStatus(f.store.connections[0]), 'disconnected')
})

test('catalog search needs a connection but never opens the fitness record', async t => {
  const run = t.mock.fn(async () => { throw new Error('Unexpected record access') })
  const f = await fixture(t, run)
  const a = await f.begin('Claude')
  const sdk = await a.finish((await a.approve()).searchParams.get('code')!)
  const result = await sdk.callTool({ name: 'searchExercises', arguments: { queries: ['Bench press'] } })
  assert.match(JSON.stringify(result.content), /barbell-bench-press/)
  assert.equal(run.mock.callCount(), 0)
})

test('tool responses wait for persistence and sync failures stay private', async t => {
  const privateError = randomKey()
  const f = await fixture(t, async (_, callback) => {
    await callback(emptyRecord())
    throw new Error(privateError)
  })
  const a = await f.begin('Claude')
  const sdk = await a.finish((await a.approve()).searchParams.get('code')!)
  await assert.rejects(sdk.callTool({ name: 'updateGoals', arguments: { content: 'Write test' } }),
    error => error instanceof StreamableHTTPError && error.code === 503 && !error.message.includes(privateError))
})

test('iPhone approval needs the browser code and explicit consent, and keeps PKCE and revocation', async t => {
  const f = await fixture(t)
  const flow = await f.begin('Claude')
  const { request, pin } = flow.consent
  assert.ok(pin && /^\d{8}$/.test(pin))
  const pairing = { request, pin }
  await assert.rejects(getConsent({ request, pin: '00000000' }), /expired/)
  const consent = await getConsent(pairing)
  assert.deepEqual(consent, { request, name: 'Claude' })
  assert.equal(f.store.connections.length, 0)
  await assert.rejects(decide(f.store, consent, true, { request, pin: '00000000' }), /expired/)
  assert.equal(await decide(f.store, consent, true, pairing), '')
  const wrongBrowser = await f.request('/connections/consent', { headers: { origin: tracker, cookie: 'other=1' } })
  assert.equal(wrongBrowser.status, 410)
  const url = new URL((await getConsent()).redirect!)
  assert.equal(url.origin + url.pathname, providers.Claude.callback)
  await assert.rejects(flow.approve(), /expired/)
  await assert.rejects(getConsent(pairing), /expired/)
  await flow.finish(url.searchParams.get('code')!)
  const [link] = f.store.connections
  assert.equal(await checkStatus(link), 'active')
  await disconnect(f.store, link)
  assert.equal(await checkStatus(link), 'disconnected')
})

test('iPhone pairing limits guesses, excludes loopback and cannot use browser cookies', async t => {
  const f = await fixture(t)
  const flow = await f.begin('ChatGPT')
  const { request, pin } = flow.consent
  const headers = { 'X-Nitka-Client': 'ios', cookie: flow.cookie }
  assert.equal((await f.request('/connections/consent', { headers })).status, 403)
  for (let i = 0; i < 5; i++) await assert.rejects(getConsent({ request, pin: '00000000' }))
  await assert.rejects(getConsent({ request, pin: pin! }))
  assert.equal((await flow.approve(false)).searchParams.get('error'), 'access_denied')
  const local = await f.begin('Desktop app', 'none', desktop.client_id)
  assert.equal(local.consent.pin, undefined)
  await assert.rejects(getConsent({ request: local.consent.request, pin: '00000000' }))
})

test('a lost iPhone approval response leaves the browser without a usable callback', async t => {
  const f = await fixture(t)
  const { consent: { request, pin } } = await f.begin('Claude')
  const headers = { 'Content-Type': 'application/json', 'X-Nitka-Client': 'ios', Authorization: 'Nitka ' + request + '.' + pin }
  const response = await f.request('/connections/consent', {
    method: 'POST', headers, body: JSON.stringify({ request, allow: true, secret: f.store.secret }),
  })
  assert.equal(response.status, 200)
  await response.body?.cancel()
  await assert.rejects(getConsent(), /expired/)
  const retry = await f.request('/connections/confirm', {
    method: 'POST', headers, body: JSON.stringify({ request, revokeKey: randomKey() }),
  })
  assert.equal(retry.status, 410)
  await assert.rejects(getConsent(), /expired/)
})
