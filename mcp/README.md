# Nitka MCP

Add `https://mcp.nitka.fit/mcp` as a remote MCP server with OAuth. ChatGPT and Claude can use Client ID Metadata Documents (CIMD). Dynamic client registration (DCR) remains available for both assistants. The single `fitness` scope allows reading and changing the entire fitness record. Access to custom connectors depends on the assistant account and workspace.

| Assistant | Setup | Exact registered callback |
| --- | --- | --- |
| ChatGPT | [Add a custom MCP server](https://developers.openai.com/plugins/deploy/connect-chatgpt) in Plugins and choose CIMD or DCR | `https://chatgpt.com/connector_platform_oauth_redirect` |
| Nitka plugin | [OpenAI submission portal](https://developers.openai.com/plugins/deploy/submission) using [Nitka’s assigned CIMD](https://chatgpt.com/oauth/ZnnMLl7nWpaY/client.json) | `https://chatgpt.com/connector/oauth/ZnnMLl7nWpaY` |
| Desktop app | [ChatGPT desktop or Codex](https://learn.chatgpt.com/docs/extend/mcp) with Streamable HTTP | `http://127.0.0.1:<port>/callback` |
| Claude | [Add a custom connector](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp), then select automatic registration | `https://claude.ai/api/mcp/auth_callback` |

Start from **Settings → Connections** in the tracker to copy the public URL and find an editable opening prompt. Use the same browser profile that holds your record. A standalone PWA or in-app browser may have separate storage. If the record is empty, wait for sync. To switch accounts, close the request, log out in Settings and log in with the right recovery secret before pairing.

If automatic registration is unavailable in ChatGPT, select **User-Defined OAuth Client**. In Nitka, open **Settings → Connections → Manual setup → Connect ChatGPT → Can’t create the plugin?** and copy the [public client ID](../shared/chatgpt.ts). Leave the client secret blank. If prompted, choose token authentication `none` and scope `fitness`. This client is registered on startup and still requires the exact ChatGPT callback, S256 PKCE and your approval. Never enter your Nitka recovery secret in ChatGPT.

On ChatGPT desktop, open **Settings → MCP servers**. If Nitka is missing, choose **Add server → Streamable HTTP**, enter `https://mcp.nitka.fit/mcp`, save and restart. Choose **Authenticate** and approve on the same computer. Nitka labels loopback connections **Desktop app** because any local process can claim a public client ID. Only approve a sign-in you initiated. The desktop CIMD allows a temporary port on the fixed loopback callback. DCR binds the exact port at registration. Both flows require the same redirect at token exchange and S256 PKCE.

## Exercise library

Call `searchExercises` with `{"queries":["Reverse machine fly","Seated dumbbell shoulder press"]}`. Each of up to 20 queries returns its original text and up to five matches with `exerciseId`, name, primary and secondary muscles, equipment and `hasVideo`. Check the movement and equipment before choosing a candidate.

Keep the user's display name. Supply a matching `exerciseId` in `updatePlan` or when logging a spontaneous exercise with `logSet`. Leave it out for custom movements. The first unfinished occurrence with the requested name determines which exercise receives a set. Planned exercises inherit their link when logged. A swap takes a new `toExerciseId` for the replacement and leaves earlier sets intact. Read plans and sessions with `format: "json"` to see the stored links.

## Food

`updateRecipes`, `updateMeals` and `logFood` add or patch documents by ID and remove them with `removeIds`. Send recipes before the meals that link to them. A suggested meal carries `proposed: true` until the person accepts it. Retrying the suggestion leaves an accepted meal accepted. `logFood` refuses a second entry for the same planned meal unless it says `anotherPortion: true`, so the assistant and the person cannot both log one dinner by accident.

`getShoppingList` works the list out from accepted meals and their recipes. It names any meal it could not count. `updateShoppingList` stores only extras and amounts already bought, and the server builds the item IDs. Kilograms and grams of one ingredient share an item, as do litres and millilitres. Other units stay separate, so recipes should use the same name and unit for an ingredient.

Calories and macros stay unknown until someone supplies them. Totals marked partial cover only the entries with values.

## Tool safety

Ten tools read the connected record. A separate read-only tool, `searchExercises`, searches the bundled catalog without opening the record. All tools require OAuth and declare `openWorldHint: false`. Only `addNote`, `startSession` and `logSet` are additive writes. The other thirteen writes declare `destructiveHint: true` because they can replace or remove data, change a workout or mark an activity skipped. For example, `recordMeasurement` can overwrite an existing reading by ID.

The [tool discovery test](tools.test.ts) checks the flags returned by `tools/list` against each tool’s intended effect. Recheck that list whenever a tool gains a new way to modify a record.

## Run locally

Use Node 24 and Bun. Run these commands from the repository root.

```sh
bun install
cd mcp
bun run typecheck
bun run test
NITKA_DATA_DIR="$HOME/.local/share/nitka-mcp" PORT=8787 bun run start
```

The service binds to `127.0.0.1`. A successful `GET /health` returns `{"ok":true}`. This checks the process, without contacting Evolu. An unauthenticated request to `/mcp` should return 401 with a `WWW-Authenticate` challenge. Streamable HTTP uses stateless JSON responses to POST. There is no persistent SSE session. Authenticated GET and DELETE return 405.

[The integration tests](auth.test.ts) exercise the SDK's OAuth client, tracker API, real HTTP listener, SQLite and tool handlers with synthetic records in memory. [The live smoke test](../scripts/test-mcp.mjs) additionally writes synthetic encrypted changes to the configured external Evolu relays. To run it against a disposable local process, use `node scripts/test-mcp.mjs --local` from the repository root.

## Deployment

For assistant plan alerts, see [Expo setup and verification](../tracker/docs/assistant-alerts/README.md). With no `NITKA_EXPO_ACCESS_TOKEN`, registration is unavailable and MCP still saves plan changes for review after sync.

Follow the [host and release instructions](../ops/README.md). Run **one process** for all routes. Put `NITKA_DATA_DIR` on a private persistent volume outside the checkout. The default port is 8787. Roll back code independently from `connections.sqlite`. Restoring a stale database can restore revoked grants. If the current revocation state is lost, invalidate all grants and pair again.

- Terminate HTTPS at the trusted reverse proxy on port 443. Preserve Host, Origin, Authorization, Cookie, Set-Cookie and the MCP headers. Replace untrusted forwarding headers with the observed peer address. Keep request logging, body capture, caching, core dumps and swap disabled.
- Route the entire host to Node, including `/.well-known/`, `/connections/`, OPTIONS and OAuth paths. The process permits 60 combined registration and authorization requests per source address per minute and 16 outstanding tool calls. Monitor limits and SQLite growth with aggregate metrics.
- Serve [the tracker](../tracker/vercel.json) at `https://app.nitka.fit` with the network-only `/approve` entry and its script rewrites, frame protections and a no-referrer policy. Browser consent requests only accept that exact origin. Localhost is useful for tests. The browser approval flow needs the two configured HTTPS origins.
- Verify pairing, a write visible on the phone, token reuse after a restart and independent disconnection in both provider accounts before promising setup or session behavior. The SDK tests emulate the providers. They cannot establish either product's token retention policy.

## Authorization and storage

For each new CIMD authorization, Nitka fetches only the corresponding allowlisted document for [ChatGPT](https://chatgpt.com/oauth/client.json), [Codex](https://chatgpt.com/oauth/codex/client.json) or [Claude](https://claude.ai/oauth/mcp-oauth-client-metadata) over HTTPS. The request has a five-second timeout, a 16 KiB response limit and no redirects. Nitka checks the client ID, callback, authorization code flow and support for `none` in the [supported methods](https://developers.openai.com/plugins/build/auth) or the single method if the list is absent. If validation fails, new CIMD authorizations fail closed. Existing grants and revocation work without fetching the document.

1. The resource and issuer publish [protected resource metadata](https://mcp.nitka.fit/.well-known/oauth-protected-resource/mcp) and [authorization server metadata](https://mcp.nitka.fit/.well-known/oauth-authorization-server). The issuer is `https://mcp.nitka.fit`. The only audience is the full MCP URL. CIMD uses `none`. DCR supports `none`, `client_secret_basic` and `client_secret_post`.
2. The registered callback determines the consent name. The server requires PKCE S256 and echoes state and the exact issuer on both approval and denial for [ChatGPT's stable callback](https://developers.openai.com/plugins/build/auth). A Secure, HttpOnly, host-only cookie binds consent to one browser for ten minutes. The tracker checks the request ID again when submitting a decision. For HTTPS callbacks the browser can hand off that request ID to the iPhone app. An eight-digit code shown only to the cookie holder is also required to fetch and decide the request from iOS. Five wrong guesses disable handoff. Either decision consumes the same pending request. The server releases an approved callback only after the phone saves the revocation key and confirms it. The original browser has two minutes from the decision to retrieve the callback with its cookie and finish sign-in. Native requests omit cookies and Origin and send `X-Nitka-Client: ios`. The header selects the transport and confers no authority. Status and disconnect still require a revocation key.
3. On approval the tracker sends only the shared fitness owner secret. It stores a separate revocation key under the private app owner before navigating to the assistant. The callback carries a single-use two-minute authorization code. A restart discards pending requests and codes. Start the pairing again if interrupted.
4. After the verifier succeeds, the server issues a random 256-bit bearer token. SQLite contains client metadata, lookup hashes and an AES-256-GCM sealed fitness credential. HKDF derives the encryption key from the token with the connection ID as salt. The lookup hash cannot decrypt it. Requests for personal data open the shared record in memory, serialize edits per owner and wait for sync before replying.
5. The tracker can disconnect each grant using its own revocation key. The assistant can also use `POST /revoke`. The server deletes the grant and waits for outstanding work before acknowledging disconnection. Existing copies of data and writes already sent to a relay cannot be recalled.

[The prototype](../VISION.md#assistant-connections) deliberately issues tokens with no fixed expiry or refresh flow. A stolen bearer remains usable until revoked. A compromised running server could copy the shared key. Rotating that key requires migrating the record to a new owner. Never put tokens, revocation keys, recovery secrets, legacy recovery phrases or owner credentials into chat, URLs, logs or tool arguments.
