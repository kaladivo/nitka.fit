import assert from 'node:assert/strict'
import test from 'node:test'
import { createApp } from './app.ts'
import { assistantPush } from './push.ts'
import { hash, randomKey, seal, Vault } from './vault.ts'

function fixture(t: test.TestContext) {
  const vault = new Vault(':memory:')
  t.after(() => vault.db.close())
  const id = randomKey()
  const revokeKey = randomKey()
  const client = vault.register('https://example.com', 'none')
  const code = randomKey()
  vault.activate(id, client.client_id, hash(revokeKey), seal(randomKey(), code, id), code)
  const sent: { url: string; body: unknown; auth?: string | null }[] = []
  const push = assistantPush(vault, 'test-access', async (url, init) => {
    sent.push({ url: String(url), body: JSON.parse(String(init?.body)), auth: new Headers(init?.headers).get('authorization') })
    return Response.json({ data: String(url).endsWith('/send') ? { status: 'ok', id: 'ticket' } :
      { ticket: { status: 'error', details: { error: 'DeviceNotRegistered' } } } })
  })
  const app = createApp(vault, async () => { throw new Error('No record access') }, push)
  const device = { installation: crypto.randomUUID(), token: 'ExponentPushToken[test-device]', connections: [{ id, revokeKey }] }
  function request(body: object) {
    return app.request('https://mcp.nitka.fit/connections/alerts', {
      method: 'POST', headers: { 'X-Nitka-Client': 'ios', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  }
  const count = () => vault.db.prepare('SELECT count(*) AS n FROM alerts').get()?.n
  return { vault, id, push, request, device, sent, count }
}

test('registration requires the management key, opt-out affects one installation and disconnect clears all', async t => {
  const { request, device, count, vault, id } = fixture(t)
  assert.equal((await request({ ...device, connections: [{ id, revokeKey: randomKey() }] })).status, 403)
  assert.equal((await request({ ...device, token: 'invalid' })).status, 400)
  assert.equal(count(), 0)
  assert.deepEqual(await (await request(device)).json(), { enabled: true, pending: false })
  await request({ ...device, installation: crypto.randomUUID() })
  assert.equal(count(), 1)
  await request(device)
  await request({ ...device, installation: crypto.randomUUID(), token: 'ExpoPushToken[other]' })
  assert.equal(count(), 2)
  await request({ ...device, connections: [], token: null })
  assert.equal(count(), 1)
  vault.revoke(id)
  assert.equal(count(), 0)
})

test('one generic push per burst, receipt retires the device, opt-out cancels pending delivery', async t => {
  const { push, id, request, device, count, sent } = fixture(t)
  await request(device)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  push.changed(id, 'move')
  t.mock.timers.tick(9000)
  push.changed(id, 'sets')
  t.mock.timers.tick(9999)
  assert.equal(sent.length, 0)
  t.mock.timers.tick(1)
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(sent, [{
    url: 'https://exp.host/--/api/v2/push/send', auth: 'Bearer test-access',
    body: { to: device.token, title: 'Plan updated', body: 'Open Nitka to review changes.',
      data: { kind: 'assistant', event: 'sets' }, ttl: 3600 },
  }])
  t.mock.timers.tick(15 * 60_000)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(count(), 0)
  assert.deepEqual(sent[1].body, { ids: ['ticket'] })
  await request(device)
  push.changed(id, 'more')
  await request({ ...device, token: null, connections: [] })
  t.mock.timers.tick(10_000)
  assert.equal(sent.length, 2)
})
