# Product vision

People should be able to take their training, food, goals and plans between apps, assistants and coaches. The first step is to make the [Portable Fitness Record](protocol/README.md) easy to understand and inspect before anyone installs the tracker.

[Split](DESIGN.md) is the chosen visual direction for Nitka. The protocol website uses a flat mark on graphite. The tracker carries the same shape onto a light surface with a dimensional vermilion finish.

## Milestone 1 · Protocol website and local record viewer

A visitor can [read the specification](https://nitka.fit/spec/), give it to an agent and [explore a complete fitness record](https://nitka.fit/explore/) in their browser without creating an account.

### Read the specification

Use this repository as the source of truth. Build the website from the [protocol documentation](protocol/README.md), [versioned JSON Schemas](protocol/v1/schemas/), [Markdown formats](protocol/v1/formats/README.md) and [examples](protocol/v1/examples/). Each page should identify its protocol version and link to its source.

- **For people**, present the ten record types with clear navigation and worked examples. Show how a planned activity links to the session that actually happened, and how recipes, planned meals, food logs and the weekly shopping list connect.
- **For agents**, provide a stable Markdown entry point for each version, with direct links to the specification, raw schemas and examples. Serve these files on the website so an agent can read them without GitHub access or an interactive browser.

### Explore a record

Offer two ways to open the demo. Try the fictional example from this repository or select a personal export using a file picker. Support multiple files so the viewer can follow links across records.

Show every imported profile, goal document, note, plan, session, measurement, recipe, planned meal, food entry and shopping week. Let the visitor inspect a source file, follow a plan to its sessions and switch to the [Markdown context an assistant would see](protocol/v1/formats/context.md). If a file is invalid or uses an unsupported version, identify it and keep the other records available.

**Personal files stay in the browser.** Read, validate and display them locally. Never upload their contents to the website, analytics or an AI service. Keep the demo read-only and let visitors clear their data.

The viewer can also open a [read-only snapshot from Evolu](tracker/README.md#open-your-synced-record-in-the-explorer) with a viewer key.

### How we'll know it works

A visitor can open the example week, follow the planned bench press to the logged dumbbell substitution and read the note explaining the change. They can repeat that journey with their own export. After the site loads, the file import and viewer should still work with the network disconnected.

## Fitness tracker

The [fitness tracker](tracker/README.md) uses the same record for day-to-day planning and logging. The website gives people a way to inspect their data independently of the tracker.

## Assistant connections

We host one [MCP server](mcp/README.md) for ChatGPT and Claude. Users can connect either assistant without running a server, creating another login or pasting credentials into chat. The [local viewer](#explore-a-record) stays independent and never sends imported files to this service.

### One record, two Evolu owners

- **Master owner (`AppOwner`)** — The tracker presents the master secret as a single recovery secret that the user can save in a password manager. This owner holds private settings, the information needed to recover the fitness owner and a list of connections. The server never receives the master secret. Keeping this boundary lets us migrate the fitness record later.
- **Fitness owner (`SharedOwner`).** All ten [record types](protocol/README.md#what-travels-with-the-user) live here. The tracker and server read and write the same records. When Claude adds a note or ChatGPT moves a run, the phone sees the change on its next sync, even if it was offline during the request.

[Evolu owners](https://www.evolu.dev/docs/api-reference/common/local-first/Owner) define the sharing boundary. The server can read and change the entire fitness record while processing an authorized request. Explain this before approval.

### Connect once

1. The user taps **Connect ChatGPT** or **Connect Claude**. Open the provider's connection flow and ask the user to approve that named assistant in the tracker. Use OAuth to pair it with the right fitness owner.
2. Issue a separate high-entropy, opaque bearer token per connection. The assistant's MCP client holds it in its credential store. Keep tokens out of chat, URLs, tool arguments and logs.
3. Derive a key from the token and use authenticated encryption to protect the fitness owner's credentials for this connection. Persist only the encrypted credentials, a separate token lookup hash and necessary connection metadata. The lookup hash alone must never unlock the credentials.
4. On each request, validate the token and active connection, derive the key, decrypt the credentials in memory and execute the requested operation. Discard decrypted state after use. Never persist raw tokens, decryption keys or plaintext fitness data on the server.

**Prototype decision** · Try a token that lasts until revoked, with no scheduled expiry, refresh flow or additional key wrapping. Verify both clients can retain and reuse it across restarts. [ChatGPT documents bearer authentication](https://developers.openai.com/plugins/build/auth), but indefinite token support remains unverified. [OAuth guidance](https://www.rfc-editor.org/rfc/rfc6750#section-5.3) recommends short-lived tokens. A stolen persistent token remains usable until revoked. Revisit token lifetime before public release.

### Disconnect in Settings

Keep **Settings → Connections** out of the daily plan and workout screens. Show each connected assistant with a **Disconnect** action. The tracker must be able to revoke a connection independently of the assistant, even if the user no longer has access to that assistant.

When the user disconnects ChatGPT, invalidate that connection, stop its active sessions and delete its encrypted credentials. Confirm disconnection only after the server acknowledges it. Future calls with the old token must fail. Claude, the user's fitness history and normal phone sync must continue to work.

This design protects against theft of the server database alone. A compromised running server could capture credentials during a request. Disconnecting cannot invalidate a copied Evolu key or erase data already received. A leaked shared owner secret would require moving future writes to a new owner.
