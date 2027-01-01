# Food view

[Sandwich](../examples/food/2026-12-17-f1.json) · [Dinner](../examples/food/2026-12-17-f2.json) · [Food schema](../schemas/food.schema.json)

A food entry records something the person ate. Its nutrition values are totals for the entry, whatever the number of servings. `getMeals` returns food entries together with the [planned meals](meal.md).

## Summary

Add up each nutrient separately and use only recorded values. If some entries lack a value, mark that total as partial and say how many entries it covers. If no entry has calories, write `calories unknown`. If there are no entries, write `nothing logged`. An empty day does not mean the person ate nothing.

```markdown
Eaten · 2 entries · 620 kcal (partial, 1 of 2) · 52 g protein (partial, 1 of 2) · 68 g carbs (partial, 1 of 2) · 14 g fat (partial, 1 of 2)
```

## Detailed

Order entries by time and include their IDs. Show the planned meal ID when there is one. The sandwich has no calories, so the line says so.

```markdown
- 12:30 · Cheese sandwich (f1) · calories unknown
- 19:10 · Chicken rice bowl (f2) · 620 kcal · 52 g protein · 68 g carbs · 14 g fat · planned (p1)
```

## Full

Include the exact time with offset, original values, notes, format version and additional fields. For example, the sandwich is represented below.

```markdown
## Cheese sandwich (f1)

- Food format v1 · ../../schemas/food.schema.json
- Eaten 2026-12-17T12:30:00+01:00
- Calories, protein, carbs and fat unknown
```
