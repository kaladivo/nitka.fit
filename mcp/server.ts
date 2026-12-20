import { mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { getRequestListener } from '@hono/node-server'
import { withRecord } from '../sync/server.ts'
import { createApp } from './app.ts'
import { Vault } from './vault.ts'
import { assistantPush } from './push.ts'

const directory = process.env.NITKA_DATA_DIR
if (!directory) throw new Error('Set NITKA_DATA_DIR to a private, persistent directory.')
process.umask(0o077)
mkdirSync(directory, { recursive: true, mode: 0o700 })
const vault = new Vault(join(directory, 'connections.sqlite'))
const app = createApp(vault, withRecord, assistantPush(vault, process.env.NITKA_EXPO_ACCESS_TOKEN))
const listener = getRequestListener(app.fetch, {
  errorHandler: () => new Response(null, { status: 400 }),
})
const server = createServer({ requestTimeout: 30_000, headersTimeout: 15_000 }, listener)
server.listen(Number(process.env.PORT ?? 8787), '127.0.0.1')
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(() => vault.db.close()))
}
