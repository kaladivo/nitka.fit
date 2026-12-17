# Nitka sync

Run `bun install --frozen-lockfile`, `bun run typecheck`, `bun run test` and
`bun run build` in this directory. The tracker serves the contents of
`dist/` at `/sync/` and includes the workers and SQLite WASM in its offline cache.

## Device

Evolu keeps the AppOwner on the device with InstantStart. Opening the tracker
resumes an existing account. Only an explicit create or login adds an owner.
The recovery secret encodes the master owner secret as Base64URL with a
version prefix and a four-byte checksum. Older 24-word backups still work.
Logging out waits for a fresh relay acknowledgment for each owner with data
before removing the active account locally.
The master owner syncs the private connection list. A separate writable
SharedOwner holds the fitness record. Its secret is derived with SLIP-21 from
the AppOwner encryption key and the path `["Nitka", "fitness", 1]`. Changing that
path would open a different record. Only the derived secret goes to the MCP
service on approval.

Read with `snapshot()`, subscribe for subsequent relay and local changes, and
save the edited snapshot with its original as the second argument. This writes
only changed documents. The same applies to the connection list. A local save
resolves after SQLite stores the changes. Relay sync proceeds independently.
Recovery returns the local state first, and the subscription then supplies
downloaded data. Verify recovery on a second device before clearing site data.

Both adapters use one Evolu row per document, keyed by type and protocol ID.
A week is one document, as is each logged session. Concurrent changes to the
same document use Evolu's last-writer-wins ordering. A phone and an assistant
editing the same workout offline can overwrite one another. Wait for sync
before switching editors.

## Protocol explorer

The private viewer key encodes the shared fitness owner ID and encryption key
using `nitka-view-v1.<ownerId>.<base64url encryptionKey>`. It excludes the
fitness write key, shared owner secret, private connections and recovery secret.
Anyone who copies it can read past and future fitness changes, including older
versions of deleted entries. Clearing a view or disconnecting an assistant
does not revoke the key. Use a file export to share a single snapshot.

`readEvolu` pulls encrypted changes from the two relays, decrypts them in
memory and returns a snapshot. It uses no persistent database or subscription.
A single available relay may lag behind another device. Reopen after sync
to see new changes.

## MCP

Use Node 24. The MCP request handler serializes calls per fitness owner.
Each `withRecord` fetches the encrypted log from both relays, combines their
histories in memory, and applies the callback to the latest documents.
Throwing from the callback discards edits. A write resolves only after at
least one relay acknowledges the upload. A timeout can leave the outcome
unknown, so retry using stable record and set IDs. A document must fit
Evolu's mutation limit, and one MCP operation must fit one protocol frame.

The opt-in integration tests use synthetic data under fresh random owners
on the two real relays. Run `NITKA_LIVE_SYNC=1 bun run test` to include them.
