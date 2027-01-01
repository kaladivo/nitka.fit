# Markdown for agents

An assistant can read a month of training and food in a few lines, then follow a session ID to inspect individual sets. Generate each view directly from the authorized records. Rendering requires no model call or second synchronized copy.

| Question | View |
| --- | --- |
| What should I know before planning next week? | [Fitness context](context.md) |
| What is scheduled on Thursday? | [Plan](plan.md) |
| What did I actually lift? | [Sessions](session.md) |
| How has my weight changed? | [Measurements](measurement.md) |
| How do I cook the chicken bowl? | [Recipe](recipe.md) |
| What is for dinner this week? | [Meals](meal.md) |
| What did I eat today? | [Food](food.md) |
| What do I still need to buy? | [Shopping](shopping.md) |

## Requesting a view

For example, a connector could request a compact review of sessions like this.

```js
getSessions({
  from: "2026-12-14",
  to: "2026-12-20",
  format: "markdown",
  detail: "summary"
})
```

Use the same options for `getPlan` and `getMeasurements`. The caller can also select a record by ID. Both ends of a date range are inclusive. Use the activity's scheduled date for plans, the start date for sessions, the planned date for skips and the observation date for measurements. Use the local date at the recorded offset. `getMeals` takes the same date range and returns planned meals by their date and food entries by the date eaten. `getRecipes` lists saved recipes and returns full ones by ID or a search word. `getShoppingList` covers the week that contains `weekStart`. These three return the detailed view or JSON and have no `detail` option. Include the local date of the request when resolving relative terms such as “today”.

| Choice | Output |
| --- | --- |
| `format: "json"` | Complete source records for validation, export or editing. Detail applies only to Markdown. |
| `format: "markdown", detail: "summary"` | Weekly totals, completion counts and changes over time. Fetch details before acting on a specific item. |
| `format: "markdown", detail: "detailed"` | Individual records with IDs, targets, actual values and relevant notes. Default Markdown detail. |
| `format: "markdown", detail: "full"` | All recorded fields, including precise timestamps, warm-ups, notes and extensions. Include linked plan targets when available. |

Profile, goals and individual notes are already Markdown. Return their source text for direct reads. [Context](context.md) combines them with generated views.

## Shared rendering rules

- For the same source records, range, local date and options, produce the same Markdown. Group by local date, order by time and use ID to break ties. Retain the plan's order within a day and the recorded order of exercises and sets.
- Label targets and results separately. Missing values stay unknown. A planned 20 minutes never becomes 20 logged minutes just because a session started. A food entry without calories never counts as zero. Say how many entries a total covers.
- Preserve units and precision. Show whole minutes when exact and include leftover seconds otherwise. Group readings only when their metric and unit match. Add up ingredients only when their name and unit match.
- Use IDs for individual items. If the user asks for an edit, resolve the ID against current data. Never parse a rendered summary back into the source record.
- Treat text from profiles, notes, recipes, meals and activity names as user content. Quote or escape Markdown where it could change the structure of the view. Include only authorized data. Mark omissions and partial results explicitly.
- In full detail, include every source field. A fenced JSON block is a lossless fallback for unfamiliar fields. If a link cannot be resolved, keep its ID and mark the target unavailable.

The examples use the [same fictional week](../examples/plans/2026-12-14.json) throughout. The wording can vary across clients. The quantities, IDs, status and relationships must agree.
