# Nitka tracker

[Open the tracker](https://app.nitka.fit/) to plan your week and log workouts. For local development, follow the [build instructions](../README.md#run-locally).

## Start a workout

Choose **Create account**, review the terms and privacy notice, then choose **Agree and create account**. Save your recovery secret in a password manager. You can also copy it from **Settings → Recovery secret**. Keep it private. Nitka can’t reset it.

In **Plan**, choose **Add activity**, pick a date and enter your targets. Open the activity to start logging. To install Nitka on your home screen, follow **Settings → Install Nitka**.

## Continue a workout

Allow both devices to sync, then tap the in-progress activity in Plan. Logged sets, pauses, elapsed time and rests are saved with the session. A running timer counts time while the app is closed. GPS needs the app in the foreground and permission on that device. Unsaved fields stay on the current screen.

Nitka checks for updates at launch, when the app returns to the foreground or reconnects, and every 30 minutes while visible. Pending updates apply on Plan once local changes are saved, even with a workout in progress.

## Connect an assistant

For ChatGPT, [download the Nitka plugin](https://app.nitka.fit/nitka-plugin.zip) and select **Plugins → Add ZIP file** on the web when available. For manual setup or Claude, add `https://mcp.nitka.fit/mcp` as a remote MCP connector with OAuth.

Approve access in the browser profile that holds your Nitka record. An installed PWA may use different storage from the browser that opens an approval link. Check the profile before approving. You can also use Nitka without connecting an assistant.

Each approved client can read **and edit the entire fitness record**. Its token remains usable until revoked. Disconnect it from Settings → Connections. Revoking a token cannot retrieve information already shared. See [the trust model](../VISION.md#assistant-connections).

## Open your synced record in the explorer

In the tracker, choose **Settings → Connections → Protocol explorer → Copy viewer key**. Open the [explorer](https://nitka.fit/explore/#evolu), paste the key and choose **Open record**. The browser fetches an encrypted snapshot from the two Evolu relays and decrypts it locally. Paste the key again to refresh the snapshot.

Keep the key private. Anyone who copies it can read past and future synced fitness data, including earlier revisions. They cannot use it to edit the record or restore your account. There is no revocation switch. To share a single snapshot, use **Settings → Export record** instead. The exported ZIP is unencrypted.

## Sign in on another device

Choose **Log in** on another device and autofill or paste your recovery secret. If you saved a 24-word phrase in an earlier version, it still works. Wait for your record to sync before making changes.

**Settings → Log out** removes this account from the current browser after checking that saved changes have synced. Save your secret first. Other devices and assistant connections stay signed in.

**Settings → Delete account** disconnects known assistants and clears the current record across devices. Both relays need to be online. Choose **Finish deletion** on other devices. Earlier versions may remain readable with a viewer key while the relays retain them. See [account deletion](../sync/README.md#account-deletion).
