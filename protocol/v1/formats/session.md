# Session view

[Strength session](../examples/sessions/2026-12-17-s1.json) · [Meditation session](../examples/sessions/2026-12-17-s2.json) · [Session schema](../schemas/session.schema.json)

## Summary

Aggregate completed activity by week and activity type. Include spontaneous sessions. Count working sets individually, excluding sets marked `isWarmup: true` or `isDrop: true`. Sum known durations and distances only. If some results are missing, label the total partial. Show ongoing sessions and explicit skips separately.

```markdown
## Week of 2026-12-14

- Strength · 1 completed · 3 working sets · 14 min
- Meditation · 1 in progress
```

## Detailed

```markdown
## Thu 2026-12-17

### Strength (s1) · completed · 07:00 · 14 min
- Planned (a1) · bench press 3 × 8–12
- Bench press · 60 kg × 10 · exercise (barbell-bench-press)
- Dumbbell press · 20 kg per hand × 10/9 · exercise (dumbbell-bench-press)

### Meditation (s2) · in progress · 20:00
- Planned (a2) · 20 min
```

A slash separates consecutive set results at the same load. For example, `80 kg × 12/10/9 · RIR 2/2/1` describes three sets. Start a new group when the load changes. Keep per-hand and total loads distinct. Preserve positions for missing effort ratings with a dash. Label warm-ups and drop sets separately. Show the superset label when present. When a logged exercise carries `replaces` with the name of a swapped exercise, show which exercise it replaced.

### Timed sets and drop sets

A timed set sets `durationSeconds` and keeps `reps` at 1, so older v1 readers still accept it. A drop set continues the previous working set with less weight and no rest. This session fragment has four working sets and one drop set.

```json
[
  {
    "name": "Plank",
    "sets": [
      { "reps": 1, "durationSeconds": 45 },
      { "reps": 1, "durationSeconds": 90 }
    ]
  },
  {
    "name": "Cable row",
    "sets": [
      { "kg": 60, "reps": 10 },
      { "kg": 60, "reps": 9 },
      { "kg": 45, "reps": 8, "isDrop": true }
    ]
  }
]
```

```markdown
- Plank · 45 s/1 min 30 s
- Cable row · 60 kg × 10/9 · drop · 45 kg × 8
```

For running and other activities, include any recorded distance, duration, average heart rate, perceived effort (RPE) and notes. A simple completion needs no invented metrics.

## Full

Keep exact timestamps, including each set's `completedAt`, individual set values, exercise and session notes, and linked targets. For example, the full view of the meditation session while its timer is running could read as follows.

```markdown
## Meditation (s2) · in progress

- Session format v1 · ../../schemas/session.schema.json
- Started 2026-12-17T20:00:00+01:00
- Planned activity a2 · 2026-12-17 · 20 min target
```

If the user finishes after 18 minutes, update `s2` to `completed` with `durationSeconds: 1080`. The next read shows 18 minutes performed against a 20-minute target. The original plan and the strength session stay unchanged.
