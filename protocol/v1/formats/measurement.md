# Measurement view

[First reading](../examples/measurements/2026-12-14-m1.json) · [Later reading](../examples/measurements/2026-12-17-m2.json) · [Measurement schema](../schemas/measurement.schema.json)

## Summary

For each metric and unit, show the earliest and latest readings in the requested period with the number of observations. If there is only one observation, show it once. Avoid inferring a trend or cause.

```markdown
## 2026-12-14 through 2026-12-20

- Bodyweight · 75.4 → 75.2 kg · 2 readings
```

## Detailed

Order observations by time. Include IDs even for two readings taken on the same day. Preserve notes when present.

```markdown
## Bodyweight

- 2026-12-14 06:45 · 75.4 kg (m1)
- 2026-12-17 06:45 · 75.2 kg (m2)
```

## Full

Include the exact metric name, time with offset, original value and unit, ID, version, notes and additional fields. For example, the later reading is represented below.

```markdown
## bodyweight (m2)

- Measurement format v1 · ../../schemas/measurement.schema.json
- Measured 2026-12-17T06:45:00+01:00
- 75.2 kg
```
