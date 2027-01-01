# Nitka visual direction · Split

The [protocol website](https://nitka.fit/) and the [fitness tracker](tracker/README.md) share the Split mark. The protocol looks like a precision drawing. The app feels like a piece of sports equipment you can hold.

The running screen illustrates the visual language. The same hierarchy should work for lifting, meditation and a mixed week of activities.

## One mark, two finishes

| Protocol | Tracker |
| --- | --- |
| <img src="assets/brand/split-protocol.svg" width="128" alt="Three flat diagonal strokes"> | <img src="assets/brand/split-app-icon.png" width="128" alt="Three vermilion rubber strokes on a graphite tile"> |
| [Flat SVG](assets/brand/split-protocol.svg) | [1024 px icon](assets/brand/split-app-icon.png) · [Transparent WebP](assets/brand/split-app.webp) · [Original PNG](assets/brand/split-app-source.png) |

Three separated strokes lean forward. The middle stroke extends above and below the outer two. Keep the rounded ends, even weight and clear gaps at every size.

- **Protocol** · Use the flat mark in a single neutral tone. In the hero, place it on a faint square grid with fine construction lines, center marks and sparse vermilion dimensions. In the navigation and favicon, use only the solid silhouette.
- **Tracker** · Give the same silhouette a tactile vermilion rubber finish, rounded volume, fine surface grain and soft highlights from the upper left. Use a dark graphite tile for the app icon. Inside the app, let the object sit directly on the light surface with a soft contact shadow.
- **Small sizes** · Check the silhouette at 16 and 32 px. Keep all three strokes distinct. Use the flat treatment when the texture competes with the shape.

To reconstruct the flat geometry, use a 110 × 110 view box with a 23-unit stroke, round caps and no fill. The three centerlines run from (12, 77) to (32, 35), (33, 98) to (77, 12) and (76, 77) to (98, 35). Keep the proportions when scaling.

## Color

| Role | Protocol · dark | Tracker · light |
| --- | --- | --- |
| Background | Graphite `#191B1C` | Warm stone `#F3F3EF` |
| Primary text | Chalk `#F5F5EE` | Ink `#191B1B` |
| Secondary text | `#C4C6C5` | `#62655F` |
| Fine rules | `#3E4142` | `#CBCEC8` |
| Signal vermilion | `#FF5B34` | `#FF4D23` |

Reserve vermilion for information that needs attention. On the site, use it for the version indicator and diagram annotations. In the app, use it for live status, progress and the primary control. Use dark text on filled orange buttons. Pair color with a label or symbol.

## Typography

| Typeface | Role |
| --- | --- |
| **Barlow Condensed** · 600–700 | Bold uppercase display titles and large activity values. Keep line spacing tight on stacked headings. |
| **Inter** · 400–700 | Nitka wordmark, navigation, reading text, buttons and units. Keep body copy in sentence case. |
| **DM Mono** · 400 | Short uppercase labels, figure numbers, versions and chart scales. Use light tracking. |

Use tabular figures for changing numbers. Keep units close to their values and visibly smaller. The study uses a 121 px hero heading on a 1040 px website and a 114 px distance on a 344 px phone. Preserve the hierarchy as the available width changes.

## Applying Split

### nitka.fit · Protocol

Pair a large, two-line **NITKA / PROTOCOL** heading with the flat construction drawing. Give the open format a plain-language introduction and two clear actions, **Read the spec** and **Explore example**. Follow with the six record types in a numbered row. Use thin rules and generous space to organize the page. Keep diagrams out of the reading column in reference docs and the local viewer.

### app.nitka.fit · Tracker

For timed sessions, lead with the activity and one dominant value, place the 3D mark beside the title, use a fine tick scale for progress and keep secondary readings aligned. Keep the primary action within thumb reach and the main screen free of decorative grids.

| Activity | First thing to see | Primary action |
| --- | --- | --- |
| Easy run | Distance with goal progress, then time, pace and heart rate | Pause |
| Strength | Exercise strip, current exercise or superset, and prefilled set table with last time's values | Log set, or start and stop hold |
| Meditation | Time remaining | Pause |

Strength logging keeps the full set table in view, with dark checks on logged rows to undo, prefilled upcoming rows, warm-ups, drop sets and linked supersets rotating automatically. The bottom dock holds the primary log or hold timer button, one-tap effort that collapses once rated, and the rest timer counting down and past zero. When editing a cell on phones, Nitka's keypad shows plates per side and keeps the rest clock visible above the keys. Finish groups sets by movement and compares each top set with last time.

For a quiet session, reduce the number of readings and marks on screen. Keep the shared type, spacing and color roles. The identity should still be recognizable without the 3D object.
