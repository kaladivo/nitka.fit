import { z } from 'zod'
import { hash, type Vault } from './vault.ts'

const receipt = z.object({
  status: z.enum(['ok', 'error']),
  id: z.string().optional(),
  details: z.object({ error: z.string().optional() }).optional(),
})
const sendResult = z.object({ data: receipt })
const receiptResult = z.object({ data: z.record(z.string(), receipt) })
const lifetime = 30 * 24 * 60 * 60 * 1000

export function assistantPush({ db }: Vault, accessToken?: string, send = fetch) {
  function expire() {
    db.prepare('DELETE FROM alerts WHERE expires <= ?').run(Date.now())
  }
  expire()
  const pending = new Map<string, NodeJS.Timeout>()

  async function post(path: string, body: object) {
    const response = await send('https://exp.host/--/api/v2/push/' + path, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + accessToken },
      body: JSON.stringify(body),
    })
    if (!response.ok) throw new Error('Expo unavailable')
    return response.json()
  }

  function check(token: string, result: z.infer<typeof receipt>) {
    if (result.details?.error === 'DeviceNotRegistered') {
      db.prepare('DELETE FROM alerts WHERE token = ?').run(token)
    }
  }

  async function deliver(token: string, event: string) {
    const result = await post('send', {
      to: token, title: 'Plan updated', body: 'Open Nitka to review changes.',
      data: { kind: 'assistant', event }, ttl: 3600,
    })
    const { data } = sendResult.parse(result)
    check(token, data)
    const id = data.id
    if (data.status !== 'ok' || !id) return
    setTimeout(() => {
      void post('getReceipts', { ids: [id] }).then(response => {
        const value = receiptResult.parse(response).data[id]
        if (value) check(token, value)
      }).catch(() => {})
    }, 15 * 60_000).unref()
  }

  return {
    configured: !!accessToken,
    register(installation: string, token: string | null, connections: string[]) {
      const device = hash(installation)
      db.exec('BEGIN')
      try {
        db.prepare('DELETE FROM alerts WHERE device = ?').run(device)
        if (token) {
          const previous = db.prepare('DELETE FROM alerts WHERE token = ? AND connection = ?')
          const insert = db.prepare('INSERT INTO alerts(device, connection, token, expires) VALUES (?, ?, ?, ?)')
          for (const id of new Set(connections)) {
            previous.run(token, id)
            insert.run(device, id, token, Date.now() + lifetime)
          }
        }
        db.exec('COMMIT')
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },
    changed(connection: string, event: string) {
      if (!accessToken) return
      clearTimeout(pending.get(connection))
      pending.set(connection, setTimeout(() => {
        pending.delete(connection)
        if (!db.isOpen) return
        expire()
        const devices = db.prepare('SELECT DISTINCT token FROM alerts WHERE connection = ?').all(connection)
        for (const { token } of devices) {
          if (typeof token === 'string') void deliver(token, event).catch(() => {})
        }
      }, 10_000).unref())
    },
  }
}

export type AssistantPush = ReturnType<typeof assistantPush>
