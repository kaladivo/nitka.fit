# Nitka tracker

[Open the tracker](https://app.nitka.fit/) to plan your week, log workouts and manage meals, shopping and food. For local development, follow the [build instructions](../README.md#run-locally).

## Build for iPhone

Install Xcode and CocoaPods on macOS, then run these commands from the repository root.

```sh
bun install
bun run ios --device --configuration Release
```

Select your iPhone and development team when prompted. Use the same team for Nitka and NitkaLive in Xcode. The Release build embeds JavaScript and works without Metro. Use `bun run ios` for the simulator. Expo Go lacks Evolu’s native SQLite and Keychain modules.

Expo generates `tracker/ios/` on the first build. If you have an older generated project or change native plugins or entitlements, run `npx expo prebuild -p ios --clean` from `tracker/` before rebuilding. This replaces local Xcode edits.

The [NitkaLive widget](targets/NitkaLive/) uses `@bacons/apple-targets`. Its [workout types and intent](targets/NitkaLive/_shared/Workout.swift) compile into both targets. The [app](live-activity/app/WorkoutModule.swift) handles workout actions. The [config plugin](live-activity/plugin.js) installs the reminder delegate and adds the [workout script and sounds](live-activity/bundle.sh) to the app build.

The app handles `nitka://exercise/barbell-bench-press` and `nitka://workout`. The latter returns to the running workout, or the most recent paused workout. After a relaunch, tap the session banner to continue. Only saved changes survive termination.

For device builds, enable HealthKit, Time Sensitive Notifications and Push Notifications on the Nitka app ID and refresh the signing profile. Timer alerts are local and require no push registration. Extension builds can set `NITKA_APP_GROUP=1` during prebuild with a signing profile for `group.fit.nitka.tracker`. The app publishes the [active timer](src/workoutSnapshot.ts) as `Library/Caches/workout.json` in that group. Treat a missing file as no current workout. The extension has no access to the Evolu database or Keychain.

## Save sessions to Apple Health

On iPhone, open **Settings → Apple Health → Connect Apple Health**. Grant write access for Workouts, Walking + Running Distance and Mindful Minutes independently. Distance needs Workouts access too. To change permissions later, open iPhone **Settings → Privacy & Security → Health → Nitka**.

**Save to Apple Health** starts checked for supported sessions. Uncheck it if your Watch or another app already recorded the same workout. Nitka does not read other workouts. Review the interval before completing. It starts at the session start and uses the active duration you confirm, excluding pauses. Zero duration, future end times and unsupported activities stay in Nitka.

Nitka saves the session locally first. Tap a completed session to see its receipt or retry an unconfirmed save. Each retry uses the original export identity. No past sessions, changes from sync or assistant edits are automatically sent. Disconnect stops new exports and removes retries. Existing copies remain in Apple Health, even after edits or account deletion. Each account needs its own opt-in on each iPhone.

## Start a workout

Choose **Create account**, review the terms and privacy notice, then choose **Agree and create account**. Save your recovery secret in a password manager. You can also copy it from **Settings → Recovery secret**. Keep it private. Nitka can’t reset it.

In **Plan**, choose **Add activity**, pick a date and enter your targets. Open the activity to start logging. On the web, to install Nitka on your home screen, follow **Settings → Install Nitka**.

## Exercise library

Open **Record → Exercise library** to search by name, muscle or equipment. Select **With video** to see only exercises with demos. You can also type a name when planning, adding or swapping an exercise. Pick a suggestion or keep your own wording.

Tap an exercise name in a plan or session, or the info icon in a superset. **History** shows sets from completed sessions, including warm-ups. Known aliases such as “Bench press” and “Barbell Bench Press” share history and previous working sets. Custom exercises still have history and a tutorial search. Opening the YouTube link sends the exercise name to YouTube.

Picking a suggestion saves its library ID. To keep your own wording, open the exercise in a workout and choose **Link to library**. **Change link** lets you change or remove it. Only matching entries in that workout and its plan are updated. The ID ties together history and previous working sets even across different labels. Without a recognized ID, the tracker matches exact names and aliases.

Links like `https://app.nitka.fit/?exercise=barbell-bench-press` open the movement and your history after sign-in without changing your record.

Exercise details and history work offline. Videos load on demand from the tracker. The first local build downloads the pinned [Workout Free Videos archive](https://github.com/namnq/workout-free-videos/tree/45796889bedfdbba27faa306313522cc28f074d7) (CC0, about 54 MiB) and verifies each MP4 against the [catalog](../shared/catalog.json). The catalog also includes names, muscles and equipment from [Free Exercise DB](https://github.com/yuhonas/free-exercise-db/tree/1970b4a8326c2e2f65d289aca7f9b7420fddf48e) (Unlicense). Its photos are excluded. The [muscle diagrams](https://github.com/soroojshehryar/react-muscle-highlighter) show approximate regions where available.

## Continue a workout

Allow both devices to sync, then tap the in-progress activity in Plan. Logged sets, pauses, elapsed time and rests are saved with the session. A running timer counts time while the app is closed. GPS needs the app in the foreground and permission on that device. Unsaved fields stay on the current screen.

The web app checks for updates at launch, when the app returns to the foreground or reconnects, and every 30 minutes while visible. Pending updates apply on Plan once local changes are saved, even with a workout in progress.

## Control a workout from your iPhone

On iOS 18 or later, start a workout in Nitka. Use the Lock Screen or hold the Dynamic Island for controls. iOS also adapts the card for StandBy and can show a read-only glance in the Smart Stack on a paired Apple Watch. The Live Activity works without the optional App Group. You can continue using the app if Live Activities are disabled.

<img src="docs/live/expanded.png" width="190" alt="Expanded Dynamic Island showing a dumbbell press with per-hand weight"> <img src="docs/live/rest.png" width="190" alt="Rest countdown with Undo, add 15 seconds and Skip rest"> <img src="docs/live/run-resumed.png" width="190" alt="Run with elapsed time and last saved distance"> <img src="docs/live/meditation.png" width="190" alt="Meditation countdown">

- **Strength** — Log saves the values on the button immediately after authentication. Undo removes the last quick set. Supersets rotate after each set and rest between rounds. Pause freezes rest. Tap the card to edit values, swap exercises or add sets in Nitka.
- **Run** — The clock continues in the background. Distance shows the last saved reading. The iPhone app does not collect background GPS.
- **Meditation** — Tap **Stop meditation**, review the time and tap **Save meditation**. Plan shows the time you saved and how much is left. Open it again today and tap **Continue meditation**. The bell rings once when you reach the planned total. The timer keeps counting until you stop. Record keeps each sitting separately.

<img src="docs/meditation/partial.png" width="180" alt="Plan showing 10 minutes done and 10 left"> <img src="docs/meditation/continue.png" width="180" alt="Continue meditation after saving the first sitting"> <img src="docs/meditation/overtime.png" width="180" alt="Timer running beyond the 20-minute goal"> <img src="docs/meditation/saved.png" width="180" alt="Plan with the combined 22 minutes and 3 seconds saved">

### Workout reminders

**Assistant alerts** is a separate switch under **Settings → Reminders**. It starts off. A connected assistant can move an activity, add or remove one, change its title or target, or update exercise prescriptions. After sync, tap **Review assistant changes** on Plan, then open either activity. **Done** marks the group reviewed on this iPhone. This review also works without push.

See [Set up Expo push for assistant alerts](docs/assistant-alerts/README.md) to enable private Lock Screen alerts. Other reminders still work without an Expo project.

In **Settings → Reminders**, choose either or both reminders on this iPhone. Both start off. If you declined notification permission, choose **Open iOS Settings**, allow notifications, then turn on the reminders you want in Nitka.

- **Planned workouts** uses your local reminder time. Plans still contain dates only. Expand the notification to **Start**, **Snooze 30 min** once without unlocking, or **Reschedule** and confirm a new date. Snooze stays within the day. Several workouts share one alert with **Open plan**. Starting, skipping, moving or removing a workout updates the alert.
- **Paused workouts** reminds you once per session, one hour after you explicitly pause on this iPhone. **Resume** restarts the timer. **Review & finish** opens the paused session so you can check the duration before completing it. Running timers stay quiet.

Nitka schedules the next 14 days locally and refreshes the schedule when you open the app or the record changes. Open Nitka at least every two weeks to keep reminders going. Changes from another device take effect after sync. If the plan has changed, an old alert can take you back to Plan. iOS controls delivery and previews, which can include workout names and targets.

<img src="docs/reminders/settings.png" width="180" alt="Separate switches for planned and paused workouts and a local reminder time"> <img src="docs/reminders/actions.png" width="180" alt="An expanded run reminder with Start, Snooze and Reschedule"> <img src="docs/reminders/move.png" width="180" alt="Moving a run to a day with a strength workout"> <img src="docs/reminders/pause-actions.png" width="180" alt="A paused workout with Resume and Review and finish actions">

### Workout feedback

Open **Settings → Workout feedback** to preview or turn off in-app haptics, the rest tone and the meditation bell independently. These preferences stay on this iPhone. The meditation bell uses media volume and plays in Silent mode. Rest tones respect Silent mode. Both mix with music. Logging a set and saving a workout give haptic feedback after the local save succeeds.

Turn on **Timer alerts** to request notifications for the workout on the live card, even when Live Activities are disabled. The alert uses the current rest or meditation deadline. Pause suspends it, Resume schedules the remaining time, and Skip cancels it. After rest ends, expand the notification and choose **Rest 15 s more** to reopen Nitka and start another rest. The bell plays independently of timer alerts while Nitka is running, including with the screen locked. An untimed meditation rings when you save it.

**Time Sensitive rest alerts** is off by default. Turn it on to let rest alerts through a Focus that allows Time Sensitive notifications. Meditation always uses ordinary alerts. iOS controls delivery, sound and vibration, including routing to a paired Apple Watch. If permission is denied, use **Open iOS Settings** and then enable Timer alerts in Nitka.

<img src="docs/feedback/settings.png" width="180" alt="Workout feedback with Time Sensitive rest alerts off"> <img src="docs/feedback/rest.png" width="180" alt="Time Sensitive rest alert on the Lock Screen after opting in"> <img src="docs/feedback/extended.png" width="180" alt="Another 15 seconds of rest opened from the notification"> <img src="docs/feedback/meditation.png" width="180" alt="Ordinary meditation alert on the Lock Screen">

### If the workout changed

iPhone saves button taps in a protected local file before updating the display. On return, Nitka briefly requests a sync and checks the workout and plan again before saving. If another edit is visible, **Keep both** saves the phone version as a separate completed session. **Use synced version** discards the pending phone changes. Allow your devices to sync before switching between them. Offline edits that arrive later are still subject to the sync engine’s last-write-wins behavior.

<img src="docs/live/conflict.png" width="190" alt="Workout changed prompt"> <img src="docs/live/recovered.png" width="190" alt="Separate completed session recovered from the Live Activity">

## Plan meals, shop and cook

Open **Food** to see the week’s meals, today’s logged calories and shortcuts to **Shopping** and **Recipes**. Tap **+** on a day to plan a meal, link one of your recipes and set how many servings to cook. Setting servings to `0` marks leftovers so nothing is added to the shopping list.

When a connected assistant suggests meals, review them under **Meal suggestions** and add or decline each one. Suggested meals stay off the shopping list until you add them.

In **Recipes**, enter ingredients one per line, such as `400 g chicken breast, diced`, and steps one per line. A duration in a step, such as `12 min`, becomes a timer in cooking mode. Per-serving calories and macros are optional.

**Shopping** builds the week’s list from accepted meals with recipes, grouped by aisle when known, plus anything you add by hand. Ingredients add up only when name and unit match, with `kg` folded into `g` and `l` into `ml`. Ticking an item stores the amount needed at that moment, so scaling a meal up later asks only for the difference. Accepted meals without a recipe appear below the list. The screen stays awake while Shopping is open.

Open a recipe or a planned meal with a recipe and choose **Cook now** or **Start cooking** to step through the method with its mentioned ingredients and timers. The screen stays awake while cooking mode is open. Cooking timers sound only while Nitka is open, because iOS suspends apps in the background. When you choose **Done cooking**, Nitka opens the food log so you can record what you ate.

Tap **Log food** or tap the circle next to a planned meal to log it. When a recipe has per-serving nutrition, choose a portion or enter your own totals. Leave calories or macros blank when you do not know them. Unknown values stay blank and never count as zero, and you can ask a connected assistant to estimate and update entries later.

## Connect an assistant

For ChatGPT, [download the Nitka plugin](https://app.nitka.fit/nitka-plugin.zip) and select **Plugins → Add ZIP file** on the web when available. For manual setup or Claude, add `https://mcp.nitka.fit/mcp` as a remote MCP connector with OAuth.

On iPhone, start sign-in from your own ChatGPT or Claude account. On app.nitka.fit, expand **Have the Nitka iPhone app?**, choose **Open Nitka on iPhone** and enter the eight-digit code shown in that browser. Check the assistant and account before allowing access. Return to the same browser tab and tap **Finish sign-in** within two minutes. Never enter a code sent to you by someone else. Desktop loopback requests stay on the computer.

On the web, approve access in the browser profile that holds your Nitka record. An installed PWA may use different storage from the browser that opens an approval link. Check the profile before approving. You can also use Nitka without connecting an assistant.

Each approved client can read **and edit the entire fitness record**. Its token remains usable until revoked. Disconnect it from Settings → Connections. Revoking a token cannot retrieve information already shared. See [the trust model](../VISION.md#assistant-connections).

## Open your synced record in the explorer

In the tracker, choose **Settings → Connections → Protocol explorer → Copy viewer key**. Open the [explorer](https://nitka.fit/explore/#evolu), paste the key and choose **Open record**. The browser fetches an encrypted snapshot from the two Evolu relays and decrypts it locally. Paste the key again to refresh the snapshot.

Keep the key private. Anyone who copies it can read past and future synced fitness data, including earlier revisions. They cannot use it to edit the record or restore your account. There is no revocation switch. To share a single snapshot, use **Settings → Export record** instead. The exported ZIP is unencrypted.

## Sign in on another device

Choose **Log in** on another device and autofill or paste your recovery secret. If you saved a 24-word phrase in an earlier version, it still works. Wait for your record to sync before making changes.

**Settings → Log out** removes this account from this device after checking that saved changes have synced. Save your secret first. Other devices and assistant connections stay signed in.

**Settings → Delete account** disconnects known assistants and clears the current record across devices. Both relays need to be online. Choose **Finish deletion** on other devices. Earlier versions may remain readable with a viewer key while the relays retain them. See [account deletion](../sync/README.md#account-deletion).
