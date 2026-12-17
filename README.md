# Nitka

Nitka is an open protocol for a [portable fitness record](protocol/README.md) that follows you across apps, assistants and coaches.

[**Product vision and first milestone**](VISION.md) · Build a website where people and agents can read the specification and visitors can explore their own fitness records locally in the browser.

[**Visual direction · Split**](DESIGN.md) · Three forward strokes, drawn flat for the protocol and rendered in vermilion rubber for the tracker.

The whole project will be open source, including the app, the fitness data format and the connectors. The license is still to be chosen.

## Domains

| Domain | Service |
| --- | --- |
| `nitka.fit` | Nitka Protocol website, specification, documentation and local record viewer |
| `app.nitka.fit` | Nitka fitness tracker for planning and logging activities |
| `mcp.nitka.fit` | Hosted MCP server for ChatGPT and Claude |

## Run Nitka

Use Bun and Node 24. From a fresh checkout, install each package with its own lockfile.

```sh
for package in shared sync tracker site mcp; do
  (cd "$package" && bun install --frozen-lockfile) || exit 1
done
(cd shared && bun run generate)
(cd sync && bun run build)
(cd site && bun run build)
(cd tracker && bun run build)
```

Serve `site/dist` and `tracker/dist` on separate localhost ports. For Expo development run `cd tracker && bun start`. The current release targets the web. The tracker build uses Python 3 to package the [ChatGPT plugin](skill/README.md).

[Publish the static sites](scripts/publish-web.sh) with `scripts/publish-web.sh site` and `scripts/publish-web.sh tracker` from a Vercel CLI session with access to the projects. The builds use the local checkout. Rebuild the website when [the protocol](protocol/) changes.

### Open your synced record in the explorer

In the tracker, choose **Settings → Connections → Protocol explorer → Copy viewer key**. Open the [explorer](https://nitka.fit/explore/#evolu), paste the key and choose **Open record**. The browser fetches an encrypted snapshot from the two Evolu relays and decrypts it locally. Paste the key again to refresh the snapshot.

Keep the key private. Anyone who copies it can read past and future synced fitness data, including earlier revisions. They cannot use it to edit the record or restore your account. There is no revocation switch. To share a single snapshot, use **Settings → Export record** instead. The exported ZIP is unencrypted.

### Sign in on another device

Choose **Create account**, review the terms and privacy notice, then choose **Agree and create account**. Your browser may offer to save your recovery secret as a password. You can also copy it from **Settings → Recovery secret**. Keep it private. Nitka can’t reset it.

Choose **Log in** on another device and autofill or paste your recovery secret. If you saved a 24-word phrase in an earlier version, it still works. Wait for your record to sync before making changes.

**Settings → Log out** removes this account from the current browser after checking that saved changes have synced. Save your secret first. Other devices and assistant connections stay signed in.

**Settings → Delete account** disconnects known assistants and clears the current record across devices. Both relays need to be online. Choose **Finish deletion** on other devices. Earlier versions may remain readable with a viewer key while the relays retain them. See [account deletion](sync/README.md#account-deletion).

### Continue a workout

Allow both devices to sync, then tap the in-progress activity in Plan. Logged sets, pauses, elapsed time and rests are saved with the session. A running timer counts time while the app is closed. GPS needs the app in the foreground and permission on that device. Unsaved fields stay on the current screen.

Nitka checks for updates at launch, when the app returns to the foreground or reconnects, and every 30 minutes while visible. A pending update waits for the last session and local write to finish, then applies on Plan.

### Connect an assistant

For ChatGPT, [download the Nitka plugin](https://app.nitka.fit/nitka-plugin.zip) and select **Plugins → Add ZIP file** on the web when available. For manual setup or Claude, add `https://mcp.nitka.fit/mcp` as a remote MCP connector with OAuth.

Approve access in the browser profile that holds your Nitka record. An installed PWA may use different storage from the browser that opens an approval link. Check the profile before approving. You can also use Nitka without connecting an assistant.

Each approved client can read **and edit the entire fitness record**. Its token remains usable until revoked. Disconnect it from Settings → Connections. Revoking a token cannot retrieve information already shared. See [the trust model](VISION.md#assistant-connections).

## Why build it?

Entering a trainer's plan exercise by exercise is tedious. When the bench is taken, changing a workout should be easy. When you go for a run after lifting, both sessions should fit on the same day.

A personal prototype already supports a useful routine. An agent reads goals and past results, writes a weekly plan, and syncs it through Evolu. The athlete logs sets on a phone. At the end of the week, the agent can see what actually happened and adjust the next plan.

Today that routine depends on a Git repository, Markdown notes, weekly JSON files and a CLI. The new app should make it accessible to someone with a phone and an existing assistant. Build it fresh. Keep personal records and credentials out of this repository.

## The first five minutes

**A new user with a working ChatGPT or Claude setup can open their first usable workout in under five minutes.** Measure from first launch until the workout is ready to start on the phone.

1. Choose **Create account** and accept the terms to open your weekly plan, or **Log in** to an existing account.
2. Choose **Connect ChatGPT** or **Connect Claude**. Open the plugin or connector directly where supported. Explain what it can read and change, ask for approval in the tracker, then offer a short, editable prompt.
3. Paste a trainer's plan, share a photo of a workout diary or ask the assistant to help plan the week. The assistant asks only for missing information and writes the result to the profile.
4. Return to the app. The week is populated and today's workout is ready. No retyping exercises.

The opening prompt could be as simple as this.

> Help me set up my training. Ask if I already have a plan. If I do, use it. Otherwise, ask what you need to plan my first week. Save my goals and schedule, then add the sessions to my calendar.

There is no starter workout library, built-in coach or in-app chat. The assistant handles the conversation. The tracker remains usable for manual logging without an assistant.

## What the app should do exceptionally well

- **Show the plan.** Make today and the week easy to read, with a month view for the bigger picture. Support several sessions per day and distinguish planned, moved, skipped and completed work.
- **Guide the session.** Show only the controls that matter for the activity in front of the user. A gym session can have warm-ups, supersets, previous weights, editable reps, quick swaps and rest timers. A run can show distance, duration and effort. A 20-minute meditation may need only a timer and a completion button.
- **Keep an accurate history.** Logging should be fast offline. A change to the plan must preserve completed work. Whether a set is logged by hand or through an assistant, it belongs to the same session.

Keep the feature set focused. A capability in the protocol earns a place in the UI only when it makes a real task easier. Avoid social feeds, ads, busy dashboards and unnecessary setup.

## The portable fitness record

The [Portable Fitness Record v1](protocol/README.md) defines the data shared by the tracker and assistants. Evolu stores and syncs it. The specification includes JSON Schemas, [a fictional fitness record](protocol/v1/examples/) and [Markdown formats for agents](protocol/v1/formats/README.md).

Start with the [example context document](protocol/v1/formats/context.md#example-contextmd). It shows what a new assistant can learn in one read. Follow the IDs back to individual records to inspect a session or change a plan. The [viewer](site/), [tracker](tracker/) and [MCP tools](mcp/) use the same [record types](shared/types.ts).

| Record | What travels with the user |
| --- | --- |
| Profile | Preferences, equipment, schedule and constraints |
| Goals | Long-term direction, milestones and current priorities |
| Coaching notes | Decisions, reasoning, observations and weekly reviews |
| Plan | Dated sessions, recurring activities, exercises and targets |
| Sessions | Actual sets, times, distances, effort, substitutions, skips and notes |
| Measurements | Timestamped observations such as bodyweight or resting heart rate |

Use structured data for things the app needs to display, measure or update. Keep free-form context as editable Markdown in Evolu, including the kind of coaching memory previously kept in `GOALS.md`. A new assistant should be able to pick up where the previous one left off. Allow a complete export.

Start with these scenarios when designing the format and the ChatGPT and Claude tools.

- “The bench is taken. Swap the remaining sets and keep the two I've finished.”
- “Move today's gym session to Friday. Leave tonight's run where it is.”
- “Here's my run screenshot. Log it against the planned run.”
- “Add 20 minutes of meditation every evening before bed.”
- “Review what I actually did, update my goals and plan next week.”

A change to one session should not require replacing a week. Use stable identities so renaming an exercise or moving a session preserves its history. Retrying a request should not double-log an activity.

## First version and tradeoffs

After the protocol website, build a free, phone-first, offline-capable PWA. Connect ChatGPT and Claude through [our hosted MCP server](VISION.md#assistant-connections). The tracker works independently when no assistant is connected.

Keep the recovery secret private. The app and authorized assistants work on one shared fitness record. Each connection has its own token and can be disconnected in **Settings → Connections**. Test pairing, reads, writes and disconnection on a phone before promising one-tap setup.

Later, explore limited access for trainers, physiotherapists and doctors. A trainer might edit the plan while a physiotherapist reviews selected activities. An assistant can prepare a report from an export. A professional portal, granular sharing, notifications, native apps, Apple Health and Watch integration are outside the first version.

Keep core tracking, history and export free. Optional paid native features or managed services are ideas to test. No pricing model has been chosen.

## What to learn from existing products

[Strong](https://help.strongapp.io/article/235-export-workout-data) inspired the gym logging experience. [Kraftlab](https://kraftlab.app/) showed how lifting and running can share a calendar, but the first-use experience felt overwhelming and buggy in our trial. [Tally](https://tallyworkout.app/connect/mcp) and [MakoFit](https://mako.fit/) are references for live assistant edits. [Swole Protocol](https://swoleprotocol.com/how-it-works) inspired the idea of training memory that follows the user between assistants.

The first test is whether someone can bring their own plan, start training in under five minutes and come back next week without needing help.
