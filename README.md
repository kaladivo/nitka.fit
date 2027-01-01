<p align="center">
  <a href="https://nitka.fit/"><img src="assets/brand/split-app.webp" width="92" alt="Nitka"></a>
</p>

<h1 align="center">Nitka</h1>

<p align="center">
  A training and food tracker with a portable fitness record you can take between apps, assistants and coaches.
</p>

<p align="center">
  <a href="https://nitka.fit/"><strong>nitka.fit</strong></a> ·
  <a href="https://app.nitka.fit/">Open tracker</a> ·
  <a href="https://nitka.fit/explore/">Explore a sample week</a> ·
  <a href="https://nitka.fit/spec/">Read the spec</a>
</p>

## When the plan changes

You’re one set into bench press when someone else needs the bench. You switch to dumbbells for the last two sets.

[![Set 1 was a 60 kg bench press for 10 reps. Sets 2 and 3 were dumbbell presses at 20 kg per hand for 10 and 9 reps.](assets/bench-press.svg)](https://nitka.fit/explore/#plans)

Your [plan](protocol/v1/examples/plans/2026-12-14.json) still shows three sets of bench press. The [session](protocol/v1/examples/sessions/2026-12-17-s1.json) records what you lifted, and [your note](protocol/v1/examples/notes/2026-12-17-n1.md) explains why you switched. [See what an assistant reads](https://nitka.fit/explore/#context) before it plans your next workout.

## Try Nitka

- **Browse exercises.** [Search by name, muscle or equipment](https://nitka.fit/exercises/) or download the [versioned catalog](https://nitka.fit/exercises/v1/exercises.json). Exercise IDs connect plans with history across different display names.
- **Explore without an account.** [Open the sample week](https://nitka.fit/explore/#plans) and choose **View session** to compare the plan with the workout. Open [Meals](https://nitka.fit/explore/#meals) or [Shopping](https://nitka.fit/explore/#shopping) to see how dinner for four scales a recipe and subtracts what is already in the fridge.
- **Track training and food.** [Open the tracker](https://app.nitka.fit/), create an account and save your recovery secret. Add an activity or meal to your week, follow recipes in cooking mode and log offline from your phone. See the [tracker guide](tracker/README.md) for sync, recovery and exports.
- **Take your record with you.** Choose **Settings → Export record** to download a ZIP of Markdown and JSON files. [Open it locally](https://nitka.fit/explore/#import) in the viewer. Keep the ZIP private. It’s unencrypted.
- **Connect an assistant if you want one.** Install the [ChatGPT plugin](skill/README.md) or [connect ChatGPT or Claude over MCP](mcp/README.md). Each approved assistant can **read and edit your entire record** until you disconnect it in **Settings → Connections**.

## Inside the repo

| Directory | What’s inside |
| --- | --- |
| [protocol](protocol/README.md) | Portable Fitness Record v1, [JSON Schemas](protocol/v1/schemas/), [Markdown formats](protocol/v1/formats/README.md) and [fictional records](protocol/v1/examples/) |
| [site](site/) | [nitka.fit](https://nitka.fit/), the specification and the in-browser record viewer |
| [tracker](tracker/) | One Expo app for [web](https://app.nitka.fit/), [iPhone](tracker/README.md#build-for-iphone) and Android |
| [shared](shared/) | [Exercise catalog](shared/catalog.json), record types, validation and Markdown for assistants |
| [sync](sync/README.md) | Local storage and encrypted sync with Evolu |
| [mcp](mcp/README.md) · [skill](skill/README.md) | OAuth, MCP tools and the ChatGPT plugin |

## Run locally

Use Bun and Node.js 24. Install all five workspaces from the repository root with one lockfile.

```sh
bun install
```

### Tracker

Run one of these commands from the root.

| Command | Target | Requirements |
| --- | --- | --- |
| `bun run android` | Android | Android SDK, JDK and an emulator or device |
| `bun run ios` | iOS Simulator | macOS, Xcode and CocoaPods. See [iPhone setup](tracker/README.md#build-for-iphone). |
| `bun run web` | Web development server | Python 3 |

The install prepares the native assets. You can also run `npx expo run:android` or `npx expo run:ios` inside `tracker/`. Expo generates the ignored native projects on first use. Expo Go lacks the native SQLite module.

The web tracker builds its sync workers automatically. The first web tracker and website builds each download a pinned video archive (about 54 MiB) and verify each clip. To serve a production build of the [local tracker](http://127.0.0.1:8001/), run

```sh
bun run --cwd tracker build
python3 -m http.server 8001 --bind 127.0.0.1 --directory tracker/dist
```

### Website and record viewer

The separate [local website](http://127.0.0.1:8000/) includes the sample week.

```sh
bun run --cwd site build
python3 -m http.server 8000 --bind 127.0.0.1 --directory site/dist
```

See [MCP development](mcp/README.md#run-locally) for the optional server and [publish-web.sh](scripts/publish-web.sh) for deployment.

## Contributing

Run `bun run --filter '*' test` from the root or `bun run test` in each package you change. After editing a schema, regenerate the validators with `(cd shared && bun run generate)`. Rebuild the website after changing the protocol. See the [product vision](VISION.md) and [design guide](DESIGN.md) for background.

Use fictional workouts and meals in tests and bug reports. Keep exports, recovery secrets, viewer keys and sign-in links out of issues and pull requests. For private help, see [Nitka support](https://nitka.fit/support/).

## License

A license has not yet been selected.
