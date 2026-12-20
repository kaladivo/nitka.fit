import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'

export const issuer = 'https://mcp.nitka.fit'
export const resource = issuer + '/mcp'
export const scope = 'fitness'
export const randomKey = () => randomBytes(32).toString('base64url')
export const hash = (value: string) => createHash('sha256').update(value).digest('base64url')

function key(token: string, id: string) {
  return Buffer.from(hkdfSync('sha256', token, id, `${resource} ${scope} owner v1`, 32))
}

export function seal(secret: string, token: string, id: string) {
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(token, id), nonce)
  const data = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()])
  return Buffer.concat([nonce, cipher.getAuthTag(), data])
}

function open(data: Uint8Array, token: string, id: string) {
  const decipher = createDecipheriv('aes-256-gcm', key(token, id), data.subarray(0, 12))
  decipher.setAuthTag(data.subarray(12, 28))
  return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8')
}

export class Vault {
  readonly db: DatabaseSync

  constructor(path: string) {
    this.db = new DatabaseSync(path)
    this.db.exec(`
      PRAGMA secure_delete = ON;
      CREATE TABLE IF NOT EXISTS clients (
        id TEXT PRIMARY KEY, redirect TEXT NOT NULL, method TEXT NOT NULL, secret_hash TEXT
      ) STRICT;
      CREATE TABLE IF NOT EXISTS connections (
        id TEXT PRIMARY KEY, client TEXT NOT NULL REFERENCES clients(id),
        revoke_hash TEXT NOT NULL, token_hash TEXT UNIQUE NOT NULL, credential BLOB NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS alerts (
        device TEXT NOT NULL, connection TEXT NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
        token TEXT NOT NULL, expires INTEGER NOT NULL, PRIMARY KEY (connection, device)
      ) STRICT;
    `)
  }

  register(redirect: string, method: string) {
    const id = randomKey()
    const secret = method === 'none' ? undefined : randomKey()
    this.db.prepare('INSERT INTO clients VALUES (?, ?, ?, ?)').run(id, redirect, method, secret ? hash(secret) : null)
    return { client_id: id, client_secret: secret, client_secret_expires_at: secret ? 0 : undefined }
  }

  rememberPublicClient(id: string, redirect: string) {
    this.db.prepare("INSERT INTO clients VALUES (?, ?, 'none', NULL) ON CONFLICT(id) DO NOTHING").run(id, redirect)
  }

  client(id: string) {
    return this.db.prepare('SELECT * FROM clients WHERE id = ?').get(id)
  }

  activate(id: string, client: string, revokeHash: string, sealed: Uint8Array, code: string) {
    const token = randomKey()
    const credential = seal(open(sealed, code, id), token, id)
    this.db.prepare('INSERT INTO connections VALUES (?, ?, ?, ?, ?)').run(id, client, revokeHash, hash(token), credential)
    return token
  }

  lookup(token: string) {
    const row = this.db.prepare('SELECT id, credential FROM connections WHERE token_hash = ?').get(hash(token))
    if (typeof row?.id !== 'string' || !(row.credential instanceof Uint8Array)) return
    try {
      return { id: row.id, secret: open(row.credential, token, row.id) }
    } catch {
      return
    }
  }

  connection(id: string) {
    return this.db.prepare('SELECT revoke_hash FROM connections WHERE id = ?').get(id)
  }

  revoke(id: string) {
    this.db.prepare('DELETE FROM connections WHERE id = ?').run(id)
  }

  revokeToken(token: string, client: string) {
    const row = this.db.prepare('DELETE FROM connections WHERE token_hash = ? AND client = ? RETURNING id')
      .get(hash(token), client)
    if (typeof row?.id === 'string') return row.id
  }
}
