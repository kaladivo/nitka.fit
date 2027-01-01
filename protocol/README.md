# Portable Fitness Record v1

A fitness record travels with its owner across trackers, assistants and coaches. It captures the person's goals, what they planned, what they actually did and what they learned. It also covers recipes, planned meals, food and shopping. A run, an evening meditation and dinner for four can all belong to the same day.

**Version 1** defines the record format and how to read it as Markdown. [Explore a fictional week](https://nitka.fit/explore/) or [open your own export](https://nitka.fit/explore/#import) in the local viewer. The viewer reads the files on your device.

To create a record, open the [tracker](https://app.nitka.fit/), choose **Create account** or **Log in**, then add an activity to your week. Start the session, log what happened and finish it. You can export the record from Settings as a ZIP and inspect it in the viewer. Keep the ZIP private. Its contents are readable without a recovery secret.

Start with the [example fitness context](v1/formats/context.md#example-contextmd), then compare the [weekly plan](v1/examples/plans/2026-12-14.json) with the [strength session](v1/examples/sessions/2026-12-17-s1.json). The plan still says bench press. The session records a switch to dumbbells, and a [note](v1/examples/notes/2026-12-17-n1.md) explains why. For meals, follow [dinner for four](#food) from the recipe to the shopping list.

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
| `recipes/<id>.json` | Ingredients, steps and nutrition per serving | [Schema](v1/schemas/recipe.schema.json) · [Recipe](v1/examples/recipes/r1.json) |
| `meals/YYYY-MM-DD-<id>.json` | One planned meal on its date | [Schema](v1/schemas/meal.schema.json) · [Dinner](v1/examples/meals/2026-12-17-p1.json) · [Leftovers](v1/examples/meals/2026-12-18-p2.json) · [Proposed](v1/examples/meals/2026-12-19-p3.json) |
| `food/YYYY-MM-DD-<id>.json` | One thing the person ate, with totals for the entry | [Schema](v1/schemas/food.schema.json) · [Sandwich](v1/examples/food/2026-12-17-f1.json) · [Dinner](v1/examples/food/2026-12-17-f2.json) |
| `shopping/<id>.json` | One item added by hand, or one already bought or at home. The [full list](#shopping-list) is derived. | [Schema](v1/schemas/shopping.schema.json) · [Chicken](v1/examples/shopping/2026-12-14-chicken-breast--g.json) · [Dish soap](v1/examples/shopping/2026-12-14-dish-soap.json) |

A new profile can be empty. There are no mandatory questionnaires, goals, measurements or food logs. Store the profile, goals and notes as UTF-8 Markdown. A note may include YAML front matter with `id`, `date` and `author`. Where present, its ID and date must agree with the filename. Keep previous decisions in dated notes when updating the current profile or goals.

All other records use JSON as their source of truth. Generate [readable Markdown](v1/formats/README.md) from these records on demand. A generated `CONTEXT.md` is a view of the record and can be discarded and rebuilt.

## Exercise IDs

Every planned or logged exercise has a display `name`. Its optional `exerciseId` points to a movement in the [Nitka exercise library](https://nitka.fit/exercises/). For example, the name “Bench press” can refer to [`barbell-bench-press`](https://nitka.fit/exercises/barbell-bench-press/) in both the plan and the session.

```json
{ "name": "Bench press", "exerciseId": "barbell-bench-press", "sets": 3, "reps": [8, 12] }
```

- Choose an ID from the [catalog](https://nitka.fit/exercises/v1/exercises.json) or use `searchExercises` with a list of queries. Check the equipment and variation before assigning an ID. If nothing fits, omit the field. Keep the person's own wording.
- A known ID takes precedence over the name for exercise details and history. With a missing or unfamiliar ID, try an exact name or alias and otherwise treat it as a custom exercise. Preserve unfamiliar IDs when reading and exporting records.
- Multiple entries can share one movement ID, including repeats in a single workout. Keep them separate when logging. Copy the movement ID to the actual exercise. After a swap, use the replacement's ID if known and leave earlier sets and the plan intact.

The [catalog format](https://nitka.fit/exercises/v1/index.md) is versioned independently of the record. Published IDs stay stable across renames and media changes. Never derive them from a display name, video filename or position in the list.

## Food

Four kinds of record cover meal planning. A recipe says how to cook something. A planned meal puts it on a date. A food entry records what the person ate. A shopping item stores what they added or already have. In the example week, [dinner for four](v1/examples/meals/2026-12-17-p1.json) uses the [chicken rice bowl](v1/examples/recipes/r1.json), and the [evening food entry](v1/examples/food/2026-12-17-f2.json) links back to that dinner.

### Planned and eaten

- A planned meal is an intention. It never counts as eaten, even after its date passes. Only a food entry records eating.
- A food entry may point to its meal with `plannedMealId`. Omit the link for food outside the plan. One planned meal can have several food entries, such as a first and second helping.
- Logging food never changes the planned meal. Changing or removing a planned meal never changes a food entry.
- Keep the person's own `name` on a planned meal, even when `recipeId` links to a recipe. A planned meal without a recipe is valid.
- An assistant that suggests a meal sets `proposed: true`. To accept it, remove the flag. To decline it, remove the meal. A proposed meal adds nothing to the shopping list. Recipes are never proposed.
- If a linked recipe or planned meal is missing, keep the ID and mark the target unavailable.

### Servings and nutrition

Each document counts something different.

| Field | Meaning |
| --- | --- |
| `servings` in a recipe | How many servings the listed ingredients make |
| `servings` in a planned meal | How many servings to cook. If omitted, use the recipe's own number. `0` means leftovers, so there is nothing to cook or buy. |
| `perServing` in a recipe | Nutrition in one serving |
| `kcal`, `proteinG`, `carbsG` and `fatG` in a food entry | Totals for everything in that entry |

After someone eats one and a half servings of a 620 kcal recipe, log 930 kcal. The food entry has no servings field, and later edits to the recipe leave the logged values alone.

A missing value is unknown, never zero. Store `0` only when the person knows it is zero. Add up the known values and say how many entries they cover. The example Thursday has a 620 kcal dinner and a [sandwich without calories](v1/examples/food/2026-12-17-f1.json), so its total reads “620 kcal (partial, 1 of 2)”.

### Shopping list

The shopping list for a week is worked out from the record. Only the person's own additions and ticks are stored. To build the list for a Monday:

1. Take every planned meal from that Monday through Sunday that has an available recipe. Skip proposed meals and leftovers.
2. Multiply each ingredient amount by the servings to cook, divided by the recipe's servings.
3. Add up ingredients that share the same name and unit, which means the same [shopping item ID](#shopping-item-ids) for that week. An ingredient with neither an amount nor a unit joins a measured line with its name, and the line then shows a minimum. Names match in lower case. Convert `kg` to `g` and `l` to `ml`. No other units convert, so 200 g of onion and 2 onions stay on separate lines. An ingredient without an amount stays on the list without one.
4. Apply the week's shopping items to the lines with the same name and unit.

When showing the list, name accepted meals without an available recipe so the reader knows the list may be incomplete. Assistant views also list unaccepted proposals.

| Field | `number` | `true` |
| --- | --- | --- |
| `extra` | Amount wanted on top of what the meals need | Wanted, no amount given |
| `got` | Amount already bought or at home | Enough, whatever the amount |

An item can have both fields. An `extra` item appears even when no meal needs it. An item with only `got` appears while a meal still needs that ingredient.

The amount left to buy is the need minus `got`, never below zero. A line is done when `got` is `true` or covers the need. When someone ticks a line, store the amount needed at that moment. If the plan grows later, the list asks only for the difference. Store `true` when the line has no amount or the person has plenty. To undo a tick, remove `got`. Remove the item when it has neither field left.

The [chicken recipe](v1/examples/recipes/r1.json) makes two servings from 400 g. Dinner for four needs 800 g. The [stored item](v1/examples/shopping/2026-12-14-chicken-breast--g.json) says 500 g is already there, so 300 g remains. If dinner grows to six servings, the need becomes 1.2 kg and the list asks for 700 g. Friday's [leftovers](v1/examples/meals/2026-12-18-p2.json) add nothing.

### Shopping item IDs

The same week, name and unit always produce the same ID. Two phones that tick chicken while offline then update one item.

1. Start with the Monday, a dash and the name in lower case.
2. If there is a unit, add two dashes and the unit. Write `kg` as `g` and `l` as `ml`. These four match in upper or lower case. Keep the case of other units, because `T` and `t` can mean different things.
3. Within the name and the unit, replace each run of spaces, slashes, control characters, dashes and `. , : ; ' " ( )` with one dash. Drop dashes at either end. Keep accented letters.

| Name | Unit | ID for the week of 2026-12-14 |
| --- | --- | --- |
| Chicken breast | `kg` or `g` | `2026-12-14-chicken-breast--g` |
| Dish soap | none | `2026-12-14-dish-soap` |

### Practical food rules

Use `PROFILE.md` for practical rules such as “vegetarian”, “no mushrooms” or “20 minutes on weekdays”. Diagnoses, treatments, medication and medical diets do not belong in a Nitka record, and nutrition values are no basis for medical advice. A record cannot show that a meal is safe for someone with an allergy.

## How records change

1. **Plan.** Assign the week and each planned activity stable IDs. Use local calendar dates. Include each occurrence of a recurring activity separately, so a change to Thursday leaves Friday alone. Keep an activity's ID when moving it, even across weeks.
2. **Start.** Create a session with its own ID, `status: "in_progress"` and `startedAt`. Link to the individual activity with `plannedActivityId`. Omit the link for spontaneous activity.
3. **Log.** The app and assistants update that same session. Preserve completed sets and their original exercise when swapping the remaining work. An edited target must never rewrite actual results.
4. **Finish or skip.** Set `status` to `completed` and record known results. A skip uses `skipped`, requires a planned activity link and can omit the start time. An activity with no session remains planned, even after its date passes.
5. **Observe.** Give each measurement a distinct ID, timestamp, metric, numeric value and unit. Repeated readings belong in separate records, including readings on the same day. Correcting a reading updates its existing ID.

Food follows the same pattern. Plan a meal, accept or decline a proposal, log what was eaten and keep both records. Moving a meal to another day keeps its ID.

Identify records by ID across retries, renames and edits. Dates aid browsing. A retry of the same write must not duplicate a session, set, reading, meal or food entry. Keep links to completed work intact when changing the plan. Timestamps include a UTC offset or `Z`. The user chooses which tools may access the data. Recovery secrets and other credentials never belong in the export or generated context.

## Versioning and validation

Select a bundled schema by record type (folder or operation) and the required integer `version`. Each v1 schema checks `"version": 1` with `const`. Validate with a JSON Schema Draft 2020-12 validator with date and date-time format checks enabled.

| Field | Role |
| --- | --- |
| `version` in a JSON record | Fitness format version, usable offline |
| `$schema` in an example record | Optional editor hint relative to the file. Omit it when exporting without the schema files. Importers select a trusted local schema. |
| [`$schema`](https://json-schema.org/understanding-json-schema/reference/schema) in a schema | JSON Schema dialect |
| [`$id`](https://json-schema.org/understanding-json-schema/structuring) in a schema | Stable identifier for that schema |

Schemas validate one document at a time. Clients also check uniqueness of IDs, valid activity references, Monday week starts for plans and shopping items, dates within the week and ordered rep ranges. The date in a filename must match the record. Recipes and shopping items have no date prefix of their own, so the filename is the ID plus `.json`. An unavailable recipe or planned meal is allowed, because a person can delete a recipe and keep their meals. Activity names, metric names, units, aisles and meal slots are open strings. A client can display an unfamiliar activity using its name and duration.

Recipes, meals, food and shopping are compatible additions to v1. Records without them remain valid, and existing kinds are unchanged. A reader must skip a folder or record kind it does not know and still open the rest. It should say what it skipped and never delete that data.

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
| Recipes | `getRecipes` | `updateRecipes` |
| Meals and food | `getMeals` | `updateMeals`, `logFood` |
| Shopping | `getShoppingList` | `updateShoppingList` |

For example, “move my run to Saturday” targets planned activity `a3`. “I just finished meditating” updates session `s2`. “We have 500 g of chicken” stores `got` on the week's chicken item. “I had the leftovers” logs a food entry linked to meal `p2`. Read the current source record before editing and apply only the requested change. A weekly summary cannot reconstruct the original data.
