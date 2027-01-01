# Portable Fitness Record v1

A fitness record travels with its owner across trackers, assistants and coaches. It captures the person's goals, what they planned, what they actually did and what they learned. A run, a strength session and an evening meditation can all belong to the same day.

**Version 1** defines the record format and how to read it as Markdown. [Explore a fictional week](https://nitka.fit/explore/) or [open your own export](https://nitka.fit/explore/#import) in the local viewer. The viewer reads the files on your device.

To create a record, open the [tracker](https://app.nitka.fit/), choose **Create account** or **Log in**, then add an activity to your week. Start the session, log what happened and finish it. You can export the record from Settings as a ZIP and inspect it in the viewer. Keep the ZIP private. Its contents are readable without a recovery secret.

Start with the [example fitness context](v1/formats/context.md#example-contextmd), then compare the [weekly plan](v1/examples/plans/2026-12-14.json) with the [strength session](v1/examples/sessions/2026-12-17-s1.json). The plan still says bench press. The session records a switch to dumbbells, and a [note](v1/examples/notes/2026-12-17-n1.md) explains why.

## What travels with the user

The [example folder](v1/examples/) shows a complete portable export. The directories describe logical records. An Evolu client can store rows and assemble these documents on export.

| Path | Meaning | Example or definition |
| --- | --- | --- |
| `PROFILE.md` | Current preferences, availability, equipment and constraints | [Profile](v1/examples/PROFILE.md) |
| `GOALS.md` | Long-term direction, milestones and current priorities | [Goals](v1/examples/GOALS.md) |
| `notes/YYYY-MM-DD-<id>.md` | One dated observation, decision or review | [Note](v1/examples/notes/2026-12-17-n1.md) |
| `plans/YYYY-MM-DD.json` | One week of intended activities, named for its Monday | [Schema](v1/schemas/plan.schema.json) · [Plan](v1/examples/plans/2026-12-14.json) |
| `sessions/YYYY-MM-DD-<id>.json` | One actual session or explicit skip | [Schema](v1/schemas/session.schema.json) · [Strength](v1/examples/sessions/2026-12-17-s1.json) · [Meditation](v1/examples/sessions/2026-12-17-s2.json) |
| `measurements/YYYY-MM-DD-<id>.json` | One timestamped observation | [Schema](v1/schemas/measurement.schema.json) · [First reading](v1/examples/measurements/2026-12-14-m1.json) · [Later reading](v1/examples/measurements/2026-12-17-m2.json) |

A new profile can be empty. There are no mandatory questionnaires, goals or measurements. Store the profile, goals and notes as UTF-8 Markdown. A note may include YAML front matter with `id`, `date` and `author`. Where present, its ID and date must agree with the filename. Keep previous decisions in dated notes when updating the current profile or goals.

Plans, sessions and measurements use JSON as their source of truth. Generate [readable Markdown](v1/formats/README.md) from these records on demand. A generated `CONTEXT.md` is a view of the record and can be discarded and rebuilt.

## Exercise IDs

Every planned or logged exercise has a display `name`. Its optional `exerciseId` points to a movement in the [Nitka exercise library](https://nitka.fit/exercises/). For example, the name “Bench press” can refer to [`barbell-bench-press`](https://nitka.fit/exercises/barbell-bench-press/) in both the plan and the session.

```json
{ "name": "Bench press", "exerciseId": "barbell-bench-press", "sets": 3, "reps": [8, 12] }
```

- Choose an ID from the [catalog](https://nitka.fit/exercises/v1/exercises.json) or use `searchExercises` with a list of queries. Check the equipment and variation before assigning an ID. If nothing fits, omit the field. Keep the person's own wording.
- A known ID takes precedence over the name for exercise details and history. With a missing or unfamiliar ID, try an exact name or alias and otherwise treat it as a custom exercise. Preserve unfamiliar IDs when reading and exporting records.
- Multiple entries can share one movement ID, including repeats in a single workout. Keep them separate when logging. Copy the movement ID to the actual exercise. After a swap, use the replacement's ID if known and leave earlier sets and the plan intact.

The [catalog format](https://nitka.fit/exercises/v1/index.md) is versioned independently of the record. Published IDs stay stable across renames and media changes. Never derive them from a display name, video filename or position in the list.

## Timed sets, drop sets and planned load

These fields are optional. Records without them stay valid.

| Field | On | Meaning |
| --- | --- | --- |
| `durationSeconds` | Planned exercise, logged set | Time per set for a hold or carry. Set `reps` to 1 for a single hold. |
| `kg` or `kgPerHand` | Planned exercise, logged set | Total load or load per hand, never both. On a planned exercise, this is the target for working sets. |
| `warmupSets` | Planned exercise | Warm-up sets before the working sets. `sets` does not include them. |
| `isWarmup`, `isDrop` | Logged set | A warm-up, or a lighter set straight after the previous working set without rest. Neither counts as a working set. Never set both. |
| `completedAt` | Logged set | When the set ended, with a UTC offset or `Z`. Omit if unknown. |
| `superset` | Planned exercise, logged exercise | Exercises with the same label alternate. Rest after each round uses the `restSec` of the last member in that round. |

`reps` stays required on a timed set so older v1 readers validate the record and show one rep, while readers that know `durationSeconds` show the time. If a set has several holds, `reps` is the hold count and `durationSeconds` is the time of each hold. See the [session view](v1/formats/session.md#timed-sets-and-drop-sets) for an example.

Movements marked `timed: true` in the [catalog](https://nitka.fit/exercises/v1/index.md) default to timed sets.

When a person swaps an exercise during a session, a client can write `replaces` on the logged exercise with the name of the exercise it replaced.

## How records change

1. **Plan.** Assign the week and each planned activity stable IDs. Use local calendar dates. Include each occurrence of a recurring activity separately, so a change to Thursday leaves Friday alone. Keep an activity's ID when moving it, even across weeks.
2. **Start.** Create a session with its own ID, `status: "in_progress"` and `startedAt`. Link to the individual activity with `plannedActivityId`. Omit the link for spontaneous activity.
3. **Log.** The app and assistants update that same session. Preserve completed sets and their original exercise when swapping the remaining work. An edited target must never rewrite actual results.
4. **Finish or skip.** Set `status` to `completed` and record known results. A skip uses `skipped`, requires a planned activity link and can omit the start time. An activity with no session remains planned, even after its date passes.
5. **Observe.** Give each measurement a distinct ID, timestamp, metric, numeric value and unit. Repeated readings belong in separate records, including readings on the same day. Correcting a reading updates its existing ID.

Identify records by ID across retries, renames and edits. Dates aid browsing. A retry of the same write must not duplicate a session, set or reading. Keep links to completed work intact when changing the plan. Timestamps include a UTC offset or `Z`. The user chooses which tools may access the data. Recovery secrets and other credentials never belong in the export or generated context.

## Versioning and validation

Select a bundled schema by record type (folder or operation) and the required integer `version`. Each v1 schema checks `"version": 1` with `const`. Validate with a JSON Schema Draft 2020-12 validator with date and date-time format checks enabled.

| Field | Role |
| --- | --- |
| `version` in a JSON record | Fitness format version, usable offline |
| `$schema` in an example record | Optional editor hint relative to the file. Omit it when exporting without the schema files. Importers select a trusted local schema. |
| [`$schema`](https://json-schema.org/understanding-json-schema/reference/schema) in a schema | JSON Schema dialect |
| [`$id`](https://json-schema.org/understanding-json-schema/structuring) in a schema | Stable identifier for that schema |

Schemas validate one document at a time. Clients also check uniqueness of IDs, valid activity references, Monday week starts, dates within the week and ordered rep ranges. Activity and metric names are open strings. A client can display an unfamiliar activity using its name and duration.

Preserve unknown fields when editing v1 data. Compatible additions are optional. Breaking changes require a new version directory, new schema IDs and a documented migration. Keep old schemas available. If a reader encounters an unsupported version, report the record ID and version and leave the data untouched. The personal prototype's unversioned JSON needs explicit conversion before import.

## Reading and writing through assistants

[Agent-readable formats](v1/formats/README.md) define how to request a summary, inspect an individual record and build `getFitnessContext()`. The following names describe the intended operations. Transport, authentication and tool registration are separate implementation decisions.

| Area | Reads | Writes |
| --- | --- | --- |
| Context | `getFitnessContext` | Regenerated from source records |
| Profile and goals | `getProfile`, `getGoals` | `updateProfile`, `updateGoals` |
| Observations | `listNotes` | `addNote`, `updateNote` |
| Exercise library | `searchExercises` | Read only |
| Schedule | `getPlan` | `updatePlan`, `moveActivity` |
| Activity | `getSessions` | `startSession`, `logSet`, `swapExercise`, `finishSession`, `skipActivity` |
| Measurements | `getMeasurements` | `recordMeasurement` |

For example, “move my run to Saturday” targets planned activity `a3`. “I just finished meditating” updates session `s2`. Read the current source record before editing and apply only the requested change. A weekly summary cannot reconstruct the original data.
