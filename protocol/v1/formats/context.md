# Fitness context

`getFitnessContext()` gives a newly connected assistant one Markdown document to start from. Generate it on request from the current authorized records. `CONTEXT.md` is a convenient export name. Edits go to the underlying records.

## What to include

| Section | Source and selection |
| --- | --- |
| Profile | Current [profile](../examples/PROFILE.md), including practical constraints |
| Goals | Current [goals](../examples/GOALS.md) and priorities |
| Recent notes | Dated excerpts from [notes](../examples/notes/2026-12-17-n1.md), with attribution and IDs |
| Current week | [Plan](plan.md) for the local Monday through Sunday, with activity IDs, targets, status and session IDs |
| Recent history | [Session summaries](session.md) over the stated range, including spontaneous activity |
| Latest measurements | Most recent [reading](measurement.md) for each metric and unit, with date and ID |

Use the last four weeks ending today as the default history window. State the actual range and local date. Put the newest notes first. Keep profile and goal wording intact when including it. Use verbatim excerpts for long notes and identify omissions so the agent can request the complete note. A formatter can do this with ordinary string and date operations.

For an empty profile, say which sections have no records. Keep missing or inaccessible history distinct from zero activity. If access is limited, report partial coverage without revealing private content. Never invent goals, interpretations or advice. Those belong in the conversation or an explicitly recorded note.

## Example CONTEXT.md

This view uses the [fictional records](../examples/) as of Thursday evening, while meditation is still in progress. For this example the caller requested history from Monday through Thursday.

```markdown
# Fitness context · 2026-12-17

## Profile
I can train for 45 minutes on weekday mornings. My gym has barbells and dumbbells. I prefer to meditate before bed.

## Goals
Keep two strength sessions a week, work toward a spring half marathon and meditate for 20 minutes in the evening.

## Recent notes
- 2026-12-17 · athlete (n1)
  The bench was busy after the first set. Dumbbells worked well as a backup. Keep bench press in next week's plan.

## Week of 2026-12-14 (w1)
- Thu 17 · Strength (a1) · completed (s1)
  - Target · Bench press · 3 × 8–12 reps · rest 120 s · exercise (barbell-bench-press)
- Thu 17 · Meditation (a2) · 20 min target · in progress (s2)
- Fri 18 · Running (a3) · 5 km target · planned

## Recent history · 2026-12-14 through 2026-12-17
- Strength · 1 completed · 3 working sets · 14 min
- Meditation · 1 in progress

## Latest measurements
- Bodyweight · 75.2 kg · 2026-12-17 (m2)
```

From here an assistant can look up `s1` to see the weights used, finish `s2` when the athlete reports the result, or move `a3` without changing either Thursday session.
