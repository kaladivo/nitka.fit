# Plan view

[Source week](../examples/plans/2026-12-14.json) · [Plan schema](../schemas/plan.schema.json)

Read the planned activities first. Match each activity's ID to the session's `plannedActivityId`. A date alone is ambiguous when a person trains and meditates on the same day.

## Summary

Count each planned activity once. Show completed, in-progress, skipped and still-planned counts separately. An unplanned activity contributes only to session history. If the plan is unavailable, omit completion ratios.

```markdown
## Week of 2026-12-14 (w1)

3 planned activities · 1 completed · 1 in progress · 0 skipped · 1 remaining
```

## Detailed

Show targets, including exercise prescriptions, and the linked session's current status. For a day with several activities, keep separate lines and IDs.

```markdown
## Week of 2026-12-14 (w1)

### Thu 2026-12-17
- Strength (a1) · completed (s1)
  - Bench press · 3 × 8–12 reps · rest 120 s · exercise (barbell-bench-press)
- Meditation (a2) · 20 min target · in progress (s2)

### Fri 2026-12-18
- Running (a3) · 5 km target · planned
```

Show a timed exercise by its time per set. Include planned load, warm-up sets and the superset label when present. Keep warm-up sets separate from the working set count. In a superset, rest after each round uses the `restSec` of the last member in that round.

```markdown
- Plank · 3 × 45 s · rest 60 s
- Squat · 3 × 5 reps · 100 kg · 2 warm-up sets · rest 180 s · superset A
```

## Full

Include the week title, focus, notes and all activity fields when present. Keep exercise notes, rep ranges, target times and loads, warm-up sets, rest, reps in reserve (RIR) and superset groups. Preserve the plan after an exercise swap and show the substitution in the [session view](session.md).
