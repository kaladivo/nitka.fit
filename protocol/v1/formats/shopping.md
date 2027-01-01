# Shopping view

[Chicken at home](../examples/shopping/2026-12-14-chicken-breast--g.json) · [Dish soap](../examples/shopping/2026-12-14-dish-soap.json) · [Shopping schema](../schemas/shopping.schema.json)

Build the list for one week from accepted meals, their recipes and the stored shopping items. The [shopping rules](../../README.md#shopping-list) define the calculation. Never store the result as another record.

## Summary

```markdown
## Week of 2026-12-14

6 items · 0 done · 6 to buy
```

## Detailed

Show what the week needs, what the person already has and what is left. Name the meals behind each line and group lines by aisle when it is known. List planned meals that could not be counted, such as proposals and meals without an available recipe, because the list may be incomplete. Dinner for four doubles the [two-serving recipe](recipe.md). Chicken needs 800 g, 500 g is at home and 300 g remains. Friday's leftovers add nothing. Saturday's proposed breakfast would add nothing even with a recipe, until the person accepts it.

```markdown
## Shopping for the week of 2026-12-14

### Produce
- Broccoli · need 2 head · remaining 2 head · for Chicken rice bowl

### Meat and fish
- Chicken breast · need 800 g · got 500 g · remaining 300 g · for Chicken rice bowl

### Other
- Dish soap · need unspecified · extra wanted
- Salt · need unspecified · for Chicken rice bowl

### Pantry
- Rice · need 300 g · remaining 300 g · for Chicken rice bowl
- Soy sauce · need 4 tbsp · remaining 4 tbsp · for Chicken rice bowl

### Not included, so the list may be incomplete
- 2026-12-19 · Oats with berries (p3) · not accepted yet
```

Salt and dish soap have no amount, so the list shows `need unspecified` instead of zero. An ingredient in another unit gets its own line.

## Full

Return the derived lines and the stored items separately. Each line has its stable ID, name, unit, aisle, meals, need, remaining amount and done state. Each stored item keeps its original `got`, `extra`, `unit` and additional fields. Edits go to the stored item or the planned meal.
