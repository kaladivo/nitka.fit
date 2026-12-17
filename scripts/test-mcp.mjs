// Node 24. Both modes write synthetic data through the real Evolu relays.
// node scripts/test-mcp.mjs --local
// node scripts/test-mcp.mjs https://mcp.nitka.fit
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { mkdtempDisposableSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { chatGPTCallback, chatGPTPublicClientId } from '../shared/chatgpt.ts'

const issuer = 'https://mcp.nitka.fit'
const origin = 'https://app.nitka.fit'
const resource = issuer + '/mcp'
const target = process.argv[2]?.replace(/\/$/, '')
const randomKey = () => randomBytes(32).toString('base64url')

async function localServer(cleanup) {
  const probe = createServer().listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const { port } = probe.address()
  await probe[Symbol.asyncDispose]()

  const dir = cleanup.use(mkdtempDisposableSync(join(tmpdir(), 'nitka-mcp-')))
  const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    cwd: new URL('../mcp/', import.meta.url),
    env: { PATH: process.env.PATH, NITKA_DATA_DIR: dir.path, PORT: String(port) },
    stdio: 'ignore',
  })
  const exited = once(child, 'exit')
  cleanup.defer(() => {
    child.kill()
    return exited
  })
  const base = 'http://127.0.0.1:' + port
  for (let i = 0; i < 100 && child.exitCode === null; i++) {
    const health = await fetch(base + '/health', { redirect: 'manual', signal: AbortSignal.timeout(1000) }).catch(() => null)
    if (health?.ok) return base
    await delay(100)
  }
  assert.fail('Local MCP server failed to start. Check mcp, sync and shared dependencies.')
}

test('CIMD and DCR grants share a fitness record and disconnect independently', {
  skip: !target && 'Pass --local or ' + issuer + ' to test with live relays',
}, async () => {
  assert(target === '--local' || target === issuer, 'Expected --local or ' + issuer)
  await using cleanup = new AsyncDisposableStack()
  const base = target === '--local' ? await localServer(cleanup) : target
  const secret = randomKey()

  async function request(path, body, headers = {}, status = 200) {
    const form = body instanceof URLSearchParams
    const response = await fetch(base + path, {
      method: body ? 'POST' : 'GET', redirect: 'manual', signal: AbortSignal.timeout(30_000),
      headers: body && !form ? { 'Content-Type': 'application/json', ...headers } : headers,
      body: form ? body : JSON.stringify(body),
    })
    assert.equal(response.status, status, path.split('?')[0] + ' returned HTTP ' + response.status)
    return response
  }

  async function json(path, body, headers, status) {
    const response = await request(path, body, headers, status)
    return response.json().catch(() => assert.fail(path + ' returned invalid JSON'))
  }

  const challenge = await request('/mcp', undefined, {}, 401)
  assert(challenge.headers.get('www-authenticate')?.includes(issuer + '/.well-known/oauth-protected-resource/mcp'))
  const metadata = await json('/.well-known/oauth-protected-resource/mcp')
  assert(metadata.resource === resource && metadata.authorization_servers.includes(issuer))
  const oauth = await json('/.well-known/oauth-authorization-server')
  assert(oauth.issuer === issuer && oauth.code_challenge_methods_supported.includes('S256'))

  const manifest = JSON.parse(await readFile(new URL('../skill/mcp.json', import.meta.url), 'utf8'))
  const plugin = manifest.mcpServers.nitka
  const auth = plugin.extensions['com.openai'].auth
  assert.equal(plugin.url, resource)
  assert.equal(auth.resource, metadata.resource)
  assert.equal(auth.authorizationServerBase, oauth.issuer)
  assert.equal(auth.authorizationUrl, oauth.authorization_endpoint)
  assert.equal(auth.tokenUrl, oauth.token_endpoint)
  assert.deepEqual(auth.baseScopes, oauth.scopes_supported)
  assert.equal(auth.client.mode, 'cimd')
  assert.equal(oauth.client_id_metadata_document_supported, true)
  assert.equal(oauth.registration_endpoint, issuer + '/register')

  async function connect(name, redirect_uri, clientId) {
    const client = clientId ? { client_id: clientId } : await json('/register', {
      redirect_uris: [redirect_uri], token_endpoint_auth_method: 'none',
    }, {}, 201)
    const state = randomKey()
    const code_verifier = randomKey()
    const params = new URLSearchParams({
      client_id: client.client_id, redirect_uri, state, resource, scope: 'fitness', response_type: 'code',
      code_challenge_method: 'S256', code_challenge: createHash('sha256').update(code_verifier).digest('base64url'),
    })
    const approval = await request('/authorize?' + params, undefined, {}, 302)
    assert(approval.headers.get('location') === origin + '/connect')
    const cookie = approval.headers.get('set-cookie')?.split(';')[0]
    assert(cookie?.startsWith('__Host-nitka-approval='))
    const headers = { origin, cookie }
    const consent = await json('/connections/consent', undefined, headers)
    assert(consent.name === name)
    const { redirect, connection } = await json('/connections/consent', {
      request: consent.request, allow: true, secret,
    }, headers)
    const { id, revokeKey } = connection
    async function disconnect() {
      const result = await json('/connections/disconnect', { id, revokeKey }, { origin })
      assert(result.status === 'disconnected')
    }
    cleanup.defer(disconnect)

    const callback = URL.parse(redirect)
    assert(callback && callback.origin + callback.pathname === redirect_uri)
    assert(callback.searchParams.get('state') === state && callback.searchParams.get('iss') === issuer)
    const code = callback.searchParams.get('code')
    assert(code)
    const token = await json('/token', new URLSearchParams({
      grant_type: 'authorization_code', client_id: client.client_id, code, code_verifier, redirect_uri, resource,
    }))
    assert(token.token_type === 'Bearer' && token.access_token)

    const protocolVersion = '2025-11-25'
    let sequence = 0
    async function rpc(method, params = {}, status = 200) {
      const id = method === 'notifications/initialized' ? undefined : ++sequence
      const send = status === 200 ? json : request
      const message = await send('/mcp', { jsonrpc: '2.0', id, method, params }, {
        Authorization: 'Bearer ' + token.access_token, Accept: 'application/json, text/event-stream',
        'MCP-Protocol-Version': protocolVersion,
      }, status)
      if (status !== 200) return
      assert(message.id === id && message.result && !message.result.isError, name + ' ' + (params.name ?? method))
      return message.result
    }
    const info = await rpc('initialize', { protocolVersion, capabilities: {}, clientInfo: { name, version: '1' } })
    assert(info.protocolVersion === protocolVersion && info.serverInfo.name === 'nitka')
    await rpc('notifications/initialized', {}, 202)
    const { tools } = await rpc('tools/list')
    for (const name of ['getGoals', 'updateGoals']) assert(tools.some(tool => tool.name === name))
    for (const tool of tools) assert.deepEqual(tool._meta?.securitySchemes, [{ type: 'oauth2', scopes: auth.baseScopes }])

    return {
      disconnect,
      write: content => rpc('tools/call', { name: 'updateGoals', arguments: { content } }),
      read: async () => (await rpc('tools/call', { name: 'getGoals', arguments: {} })).content[0].text,
      checkRevoked: () => rpc('tools/call', { name: 'getGoals', arguments: {} }, 401),
    }
  }

  const chatgpt = await connect('ChatGPT', chatGPTCallback, 'https://chatgpt.com/oauth/client.json')
  const desktop = await connect('Desktop app', 'http://127.0.0.1:53494/callback', 'https://chatgpt.com/oauth/codex/client.json')
  const legacy = await connect('ChatGPT', chatGPTCallback)
  const manual = await connect('ChatGPT', chatGPTCallback, chatGPTPublicClientId)
  const claude = await connect('Claude', 'https://claude.ai/api/mcp/auth_callback')
  cleanup.defer(() => claude.write(''))
  await chatgpt.write('Synthetic goal A')
  assert(await desktop.read() === 'Synthetic goal A')
  await desktop.disconnect()
  await desktop.checkRevoked()
  assert(await manual.read() === 'Synthetic goal A')
  await manual.disconnect()
  await manual.checkRevoked()
  assert(await legacy.read() === 'Synthetic goal A')
  await legacy.disconnect()
  await legacy.checkRevoked()
  assert(await claude.read() === 'Synthetic goal A')
  await claude.write('Synthetic goal B')
  assert(await chatgpt.read() === 'Synthetic goal B')
  await chatgpt.disconnect()
  await chatgpt.checkRevoked()
  assert(await claude.read() === 'Synthetic goal B')
})
