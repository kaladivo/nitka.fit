# Meal view

[Dinner](../examples/meals/2026-12-17-p1.json) · [Leftovers](../examples/meals/2026-12-18-p2.json) · [Proposed breakfast](../examples/meals/2026-12-19-p3.json) · [Meal schema](../schemas/meal.schema.json)

Show planned meals and eaten food together by day, with separate lines for each. Match a food entry's `plannedMealId` to the meal's ID. The same name or time does not prove a link.

## Summary

Count accepted meals, proposals and days with logged food separately. A planned meal without a food entry has an unknown result.

```markdown
## Week of 2026-12-14

2 planned meals · 1 with food logged · 1 proposed · food logged on 1 day
```

## Detailed

Order meals by date, then breakfast, lunch, dinner and snack, then other slots. Show the recipe ID, servings to cook and linked food entries. `cook 4` means four servings of the recipe. `servings: 0` reads as leftovers. If a meal omits `servings`, leave the amount out and use the recipe's own number. Label a meal `proposed` until the person accepts it. Follow each day's meals with its [food entries and totals](food.md).

```markdown
### Thu 2026-12-17
- Dinner · Chicken rice bowl (p1) · recipe (r1) · cook 4 · logged (f2)
Eaten · 2 entries · 620 kcal (partial, 1 of 2) · 52 g protein (partial, 1 of 2) · 68 g carbs (partial, 1 of 2) · 14 g fat (partial, 1 of 2)
- 12:30 · Cheese sandwich (f1) · calories unknown
- 19:10 · Chicken rice bowl (f2) · 620 kcal · 52 g protein · 68 g carbs · 14 g fat · planned (p1)

### Fri 2026-12-18
- Lunch · Leftover rice bowl (p2) · recipe (r1) · leftovers · planned
Eaten · nothing logged

### Sat 2026-12-19
- Breakfast · Oats with berries (p3) · proposed
Eaten · nothing logged
```

## Full

Include the format version and every recorded field, including notes. Add the linked recipe when it is available. If it is missing, keep its ID and mark it unavailable.
