# Set up iPhone assistant alerts

The phone can review changes after sync without any push credentials. For Lock Screen delivery, configure both the iOS build and the deployed MCP connector. Neither the app nor the connector needs a copy of the other’s credentials.

<img src="settings.png" width="216" alt="Assistant alerts in Reminders"> <img src="review.png" width="216" alt="An assistant moved a run and changed bench press sets">

These simulator screenshots use a fictional week and simulated push registration. Use a signed build on your iPhone for the delivery check.

## 1. Connect the Expo project

Use the Expo account that owns Nitka and the Apple Developer team that signs `fit.nitka.tracker`. From the repository root, install the packages and sign into Expo.

```sh
bun install --frozen-lockfile
cd tracker
npx eas-cli@latest login
```

Open [Expo projects](https://expo.dev/) and select the existing Nitka project, or create one with the slug `nitka`. Copy its **Project ID** (a UUID) from project settings. Add this line to the ignored `.env.local` file in the tracker directory, substituting the UUID. Also export the same variable in your shell when using EAS CLI.

```sh
EXPO_PUBLIC_EAS_PROJECT_ID=your-project-uuid
```

```sh
export EXPO_PUBLIC_EAS_PROJECT_ID=your-project-uuid
npx eas-cli@latest project:info
```

Check the project and owner before continuing. For an organization project, set the Expo `owner` in [app.json](../../app.json) to the organization slug if EAS asks. [app.config.js](../../app.config.js) reads the project ID, sets `extra.eas.projectId` and enables the push entitlement. The project ID is public. Keep all access tokens and Apple keys out of the app, repository and client build environment.

## 2. Configure Apple delivery

1. In [Apple Developer](https://developer.apple.com/account/resources/identifiers/list), open the main app ID `fit.nitka.tracker`, enable **Push Notifications** and save. Retain HealthKit and Time Sensitive Notifications. Assistant alerts use ordinary priority. Refresh the app’s provisioning profile or let Xcode manage signing.
2. Run `npx eas-cli@latest credentials -p ios` from the tracker directory. If prompted for a build profile, use production. Select Nitka and the correct Apple team. Under **Push Notifications**, assign a valid APNs key or let EAS create one. Reuse an existing team key where appropriate. Avoid revoking keys used by other apps.
3. Enable **Enhanced Push Security** for the Expo project and create an [Expo access token](https://expo.dev/settings/access-tokens) with access to this project. Use a dedicated account with the least access available. This token goes only on the MCP host. Expo manages the Apple push key.

See [Expo setup](https://docs.expo.dev/push-notifications/push-notifications-setup/) and [push security and receipts](https://docs.expo.dev/push-notifications/sending-notifications/).

## 3. Configure the MCP host

Review the [privacy disclosure](../../../legal/privacy.md) before rollout. Commit the changes before deploying. From the repository root, run `bash ops/deploy.sh root@your-host` with the actual host, following the [host instructions](../../../ops/README.md). The script ships MCP, sync and shared from HEAD. It does not install systemd changes. Install the updated [service unit](../../../ops/nitka-mcp.service) or add the following drop-in using `sudo systemctl edit nitka-mcp` if keeping the current service unit.

```ini
[Service]
EnvironmentFile=-/etc/nitka-mcp.env
```

On the server, create a root-only file and edit it outside shell history. Keep any existing variables.

```sh
sudo touch /etc/nitka-mcp.env
sudo chown root:root /etc/nitka-mcp.env
sudo chmod 600 /etc/nitka-mcp.env
sudoedit /etc/nitka-mcp.env
```

Add one line with the server access token.

```text
NITKA_EXPO_ACCESS_TOKEN=your-expo-access-token
```

```sh
sudo systemctl daemon-reload
sudo systemctl restart nitka-mcp
curl -fsS https://mcp.nitka.fit/health
```

Allow outbound HTTPS to `exp.host` as well as the existing relay connections. The health check verifies the service is running. It does not validate APNs credentials. Avoid printing the service environment, push tokens or registration requests.

## 4. Rebuild and install

Use the same project ID for prebuild and the release bundle. In the tracker directory on a Mac with Xcode and CocoaPods, save any manual edits in the generated iOS project first. The clean prebuild regenerates it, including NitkaLive. Preserve `NITKA_APP_GROUP=1` if you already use that option. Follow the [iPhone build prerequisites](../../README.md#build-for-iphone).

```sh
bun run scripts/assets.ts --native
bunx expo prebuild -p ios --clean
bun run ios --device --configuration Release
```

Choose the physical iPhone and the same development team for both targets. A JavaScript reload alone cannot add the entitlement. Expo Go lacks Nitka’s native modules.

## 5. Verify end to end

1. Open a test record, connect an assistant under **Settings → Connections** and wait for an active connection. Open **Settings → Reminders → Assistant alerts** and allow notifications. After a denial, use **Open iOS Settings** and return to enable the switch.
2. With the phone locked, ask that assistant to move a planned Friday run to Saturday and change bench press from 3 × 8 to 4 × 6 in the same week. Use one plan update for a deterministic check. The connector waits 10 seconds after the last relevant write from that connection.
3. Expect a generic **Plan updated** notification. Open it, confirm the changes and both activity links, then tap **Done**. Reopening Nitka should keep it dismissed. Repeating an identical write, logging a set or editing on another tracker should remain silent.
4. Turn off alerts and make another change. Check that the quiet Plan review still appears after sync. If the phone is offline, reopen Nitka when connected and let it sync.

## Troubleshooting

- **Switch unavailable** — Confirm the project ID, regenerate the native project, check iOS permission, and check that the phone has a connected assistant. A build without a project ID supports local reminders and in-app review.
- **Registration fails** — Check the MCP deployment, server environment file, connection status and network. A registration requires a currently active assistant grant. Retry after OAuth finishes.
- **Review appears but no alert arrives** — Keep Nitka in the background for this check. Check iOS Focus and Notification settings, the app’s signing profile, Apple team, EAS project, APNs key and the Expo access token. The app deliberately suppresses foreground banners. Expo acceptance does not guarantee delivery.
- **Alert opens before sync** — Wait for the encrypted plan to arrive. An edit that was reviewed, reverted or overwritten can have nothing left to show. A live workout or editor stays open. Check Plan afterward.

## Behavior and limits

Each week carries at most 64 recent activity changes in its encrypted sync envelope. Review covers changes since this installation opened the record, up to 30 days. It includes activity additions, removals, moves, titles, distance and time targets, and exercise prescriptions. Note-only edits and logged sets are excluded. Older tracker versions can drop review metadata when rewriting a week. Concurrent changes to the same week still use the existing last-writer-wins rule.

The connector stores registrations in its private SQLite database. Turning off alerts or logging out requires a network connection to remove them. Revoking a grant also deletes its registrations. Open Nitka at least once every 30 days to renew them. Expo gets a generic message, a random event ID and a push token. No fitness document is sent to Expo. Delivery is best effort. The grouping timer and 15-minute receipt checks run in memory, so a service restart can interrupt delivery. In-app review works independently of these timers.
