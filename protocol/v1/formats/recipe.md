# Recipe view

[Source recipe](../examples/recipes/r1.json) · [Recipe schema](../schemas/recipe.schema.json)

Amounts make the number of servings stated at the top. Nutrition is for one serving. Scale a recipe for a planned meal in the [shopping view](shopping.md) and leave the source recipe unchanged.

## Summary

List each recipe by name with its ID, servings, time and known nutrition. Use this view to choose a recipe, then fetch its details.

```markdown
- Chicken rice bowl (r1) · 2 servings · 30 min · 620 kcal per serving
```

## Detailed

Keep ingredients and steps in their recorded order. Show the aisle, preparation notes and step timers when present. An ingredient without an amount, such as salt here, stays without one. Leave out missing nutrition values.

```markdown
## Chicken rice bowl (r1)

- 2 servings · 30 min
- Per serving · 620 kcal · 52 g protein · 68 g carbs · 14 g fat

### Ingredients
- Chicken breast · 400 g · aisle Meat and fish · diced
- Rice · 150 g · aisle Pantry
- Broccoli · 1 head · aisle Produce
- Soy sauce · 2 tbsp · aisle Pantry
- Salt

### Steps
1. Rinse the rice, then simmer it with the lid on. · timer 12 min
2. Salt the chicken and fry it until cooked through. · timer 8 min
3. Steam the broccoli until just tender. · timer 4 min
4. Serve everything over the rice with the soy sauce.
```

## Full

Include the format version and every recorded field. Show the exact amount and unit before any scaling or rounding.
