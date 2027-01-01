# Nitka privacy policy

**Effective 20 December 2026**

Nitka keeps your fitness record on your device. Evolu encrypts changes before syncing them. The sync servers receive no decryption key. **Connecting an assistant lets it and our connector read and change your entire fitness record.**

## Who we are

Q platby s.r.o., Košťálov 282, 512 02 Košťálov, Czechia, company ID (IČO) 30086621, is the controller. Contact **support@qplatby.cz** or write to that address. This policy covers nitka.fit, its Protocol explorer, the tracker at app.nitka.fit, the Nitka iPhone app and assistant connections through mcp.nitka.fit.

## What Nitka holds

**Your record.** Nitka creates an account ID and recovery secret without asking for your name or email. Your profile, goals, plans, notes, measurements, workout history, recipes, planned meals, food eaten with nutrition and shopping items sync when you’re online. Your account stores the sign-up time and version of the terms and privacy notice.

**Training and everyday food only.** Never upload medical records or enter diagnoses, treatments, medical diets or other people’s details. Even fitness measurements, notes and food entries can reveal information about your health.

**Location.** Optional GPS runs on your device. Nitka saves only distance. You can also enter it manually.

**Apple Health on iPhone.** If you connect Apple Health, Nitka can save a copy of sessions you finish on that iPhone. You choose which types to allow and can skip individual sessions. Strength, running and walking workouts include the activity and time. Runs and walks can include distance. Meditation adds Mindful Minutes. Nitka doesn’t read your Apple Health data or send it notes, sets, weights or heart rate.

Nitka keeps this account’s export preference, receipts and pending attempts on this iPhone, separate from your synced record and assistants. Your original Nitka sessions still sync and remain available to connected assistants. Disconnect under Settings → Apple Health to stop future exports. Logging out or deleting your account clears local export settings and receipts. These actions and later edits in Nitka leave previous copies in Apple Health. Manage those copies, app permissions and access by other apps in Apple Health.

**Exports.** Settings → Export record makes an unencrypted ZIP. Anyone with the file can read it. The explorer opens files in your browser without uploading them.

**Recovery secret.** Anyone with it or your signed-in browser can access your record. Your password manager may sync it. We cannot reset it. Never send it to us or an assistant.

## Where it goes

**Encrypted sync.** Nitka uses two public Evolu relays, evolu.linky.fit and evolu.eu.freedomrelay.dev. One runs in Frankfurt, Germany, and the other in Czechia. They store encrypted changes so your devices can catch up. They can see identifiers, IP addresses, timing and message sizes. We understand that neither relay keeps connection logs. Connection settings sync under a separate key that assistants never receive.

**Viewer key.** The Protocol explorer uses this key in browser memory. Anyone with a copy can read past and future synced data, including any retained versions of deleted entries. This key is read-only and currently cannot be revoked.

**Assistants.** Installing the plugin grants no access. When you approve ChatGPT, Claude or a desktop app, the tracker sends our connector a separate fitness key. We encrypt it using the assistant’s access token. It cannot restore your account. Each tool call rebuilds the whole record in server memory, even for one workout or meal. The connector returns the requested result, which may include notes, measurements and food entries, and encrypts any changes before syncing.

Disconnect in Settings → Connections to stop future requests. Logging out leaves access active. Earlier edits and results remain. Your provider handles chats and tool results under its own policies, such as those of [OpenAI](https://openai.com/policies/privacy-policy/) or [Anthropic](https://www.anthropic.com/legal/privacy).

**Assistant plan changes.** Weekly plans sync with an encrypted history of recent assistant edits, including the connection identifier, edit time and previous activity details. This lets your iPhone show what changed. The history is readable with the fitness key or viewer key and stays out of portable exports.

**Optional assistant alerts.** Turning on Assistant alerts sends an Expo push token and installation identifier to the connector. Expo and Apple process device identifiers, timing, a random edit reference and a generic message to deliver an alert. The message omits workout details and assistant names. Turn off alerts in Settings → Reminders to remove this registration. Alerts already sent can still arrive.

**Hosting and support.** Vercel hosts the site and tracker. DigitalOcean hosts the connector in Frankfurt, Germany. Providers handle network and request details to deliver and secure Nitka. Our connector and proxy keep no request or error logs. We and our email provider receive your support messages. Leave out health details and secrets.

## Why we may use personal data

- **Providing Nitka.** Our agreement with you (GDPR Article 6(1)(b)) covers the account, tracking, sync, exports and support. Without the account ID and browser storage the tracker cannot save your record.
- **Optional features.** GPS and assistant sharing rely on your consent (Article 6(1)(a)). Withdraw it by stopping GPS or disconnecting the assistant. The rest of the tracker keeps working.
- **Security and legal duties.** Our legitimate interests in securing the service, preventing abuse and resolving disputes support proportionate technical checks (Article 6(1)(f)). We also meet legal obligations (Article 6(1)(c)).

We use no analytics, crash reporting, advertising or tracking services. We make no automated decisions with legal or similarly significant effects.

## How long data stays

**Your devices.** Settings → Log out removes the account from this device. A recovery secret alone cannot restore data if every synced and local copy is gone. Keep a private export.

**Relays.** We understand that each public relay clears its storage every two months. This is a reset schedule. Devices can upload encrypted history again, including earlier versions of deleted entries. Anyone with a valid key can read retained versions.

**Account deletion.** Settings → Delete account disconnects known assistants, clears the current record and removes the account from this device. An encrypted deletion marker replaces your sign-up receipt. Choose Finish deletion on other devices. Remove exports, saved secrets and earlier chats separately.

**Connections.** Approval requests and cookies last up to ten minutes. Single-use codes last up to two minutes. We keep the connection ID, encrypted fitness key and token verification data until disconnection. The connector keeps no permanent copy of the fitness record. Client registrations have no automatic expiry.

**Alert registration.** The connector stores a push token and a hash of the installation identifier for each subscribed connection. Turning alerts off or logging out removes this iPhone’s registrations. Disconnecting an assistant removes its registrations. Registrations expire after 30 days without renewal and are cleaned up when the service starts or processes alerts.

**Support and hosting.** We keep support emails for 12 months after resolution. Contact us about deletion of retained copies. We disclose information if required by law.

## Your rights

Email **support@qplatby.cz** to ask for access, correction, erasure, restriction or portability. **You may object to processing based on legitimate interests.** We may need information to find your record or verify the request. Never send a recovery secret or viewer key. We reply without undue delay and within one month. If complex or numerous requests need up to two more months, we will tell you why within the first month.

You can complain to your local data protection authority or the Czech Office for Personal Data Protection at [uoou.gov.cz](https://uoou.gov.cz/verejnost/stiznost-na-spravce-nebo-zpracovatele). We will date revisions here and flag material changes before they take effect.
