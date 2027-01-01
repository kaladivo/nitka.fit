import { useState } from 'react'
import { Text, View } from 'react-native'
import type { Recipe } from '../../../shared/types'
import { dateText, id as newId, upsert, ymd } from '../record'
import { Action, Field, Icon, Page, Row, styles, Tap } from '../ui'
import type { FoodProps } from './Food'
import { Gone } from './Meals'
import { Empty, RecipeBody, RecipeFacts, Stepper } from './parts'
import { ingredientLine, nutritionText, number, parseIngredients, parseSteps, stepLine } from './text'

export function Recipes({ record, navigate, connect }: FoodProps) {
  const [query, setQuery] = useState('')
  const needle = query.trim().toLowerCase()
  const results = record.recipes.filter(r => [r.name, ...r.ingredients.map(i => i.name)].some(text => text.toLowerCase().includes(needle)))
    .sort((a, b) => a.name.localeCompare(b.name))
  return <Page title="Recipes" label="Food" onBack={() => navigate()}
    footer={<Action title="New recipe" icon="plus" onPress={() => navigate({ kind: 'edit-recipe' })} />}>
    {record.recipes.length > 0 ? <>
      <Field label="Search" value={query} onChangeText={setQuery} placeholder="Recipe or ingredient" />
      <View>{results.map(recipe => <Row key={recipe.id} title={recipe.name} onPress={() => navigate({ kind: 'recipe', id: recipe.id })}
        detail={[recipe.minutes && recipe.minutes + ' min', nutritionText({ kcal: recipe.perServing?.kcal, proteinG: recipe.perServing?.proteinG })].filter(Boolean).join(' · ')} />)}
        {!results.length && <Text style={styles.detail}>No matching recipes.</Text>}
      </View>
    </> : <View>
      <Empty title="No recipes yet">Add one here, or send your assistant a link, a photo or a list of what’s in the fridge.</Empty>
      <Row title="Connect ChatGPT or Claude" icon="link" onPress={connect} />
    </View>}
  </Page>
}

export function RecipePage({ record, save, navigate, id }: FoodProps & { id: string }) {
  const recipe = record.recipes.find(r => r.id === id)
  const [servings, setServings] = useState(recipe?.servings ?? 1)
  const [confirm, setConfirm] = useState(false)
  if (!recipe) return <Gone close={() => navigate()} />
  const upcoming = record.meals.filter(m => m.recipeId === id && m.date >= ymd()).map(m => dateText(m.date))
  return <Page title={recipe.name} onBack={() => navigate()} action={
    <Tap label="Edit" onPress={() => navigate({ kind: 'edit-recipe', id })} style={{ ...styles.row, minHeight: 44, gap: 7 }}>
      <Icon name="edit-2" size={16} /><Text style={styles.strong}>Edit</Text>
    </Tap>
  } footer={<>
    <Action title="Plan this meal" icon="calendar" onPress={() => navigate({ kind: 'plan', date: ymd(), recipeId: id })} />
    <Action title="Cook now" icon="play" tone="outline" onPress={() => navigate({ kind: 'cook', recipeId: id })} />
  </>}>
    <RecipeFacts recipe={recipe} />
    {upcoming.length > 0 && <Text style={styles.detail}>Planned for {upcoming.join(', ')}</Text>}
    <Stepper label={servings === 1 ? 'Serving' : 'Servings'} value={servings} change={setServings} />
    <RecipeBody recipe={recipe} factor={servings / recipe.servings} />
    {confirm ? <View style={{ gap: 12 }}>
      <Text style={styles.body}>Delete this recipe? Planned meals keep their name but lose the ingredients. Logged food stays the same.</Text>
      <Action title="Delete recipe" tone="danger" onPress={() => {
        save({ ...record, recipes: record.recipes.filter(r => r.id !== id) })
        navigate()
      }} />
      <Action title="Keep recipe" tone="outline" onPress={() => setConfirm(false)} />
    </View> : <Row title="Delete recipe" icon="trash-2" onPress={() => setConfirm(true)} />}
  </Page>
}

const text = (value?: number) => String(value ?? '')

export function EditRecipe({ record, save, navigate, id }: FoodProps & { id?: string }) {
  const initial = record.recipes.find(r => r.id === id)
  const [name, setName] = useState(initial?.name ?? '')
  const [servings, setServings] = useState(initial?.servings ?? 2)
  const [minutes, setMinutes] = useState(text(initial?.minutes))
  const [ingredients, setIngredients] = useState(initial?.ingredients.map(ingredientLine).join('\n') ?? '')
  const [steps, setSteps] = useState(initial?.steps.map(stepLine).join('\n') ?? '')
  const [facts, setFacts] = useState({
    kcal: text(initial?.perServing?.kcal), proteinG: text(initial?.perServing?.proteinG),
    carbsG: text(initial?.perServing?.carbsG), fatG: text(initial?.perServing?.fatG),
  })
  if (id && !initial) return <Gone close={() => navigate()} />
  const nutrition = { kcal: number(facts.kcal), proteinG: number(facts.proteinG), carbsG: number(facts.carbsG), fatG: number(facts.fatG) }
  function submit() {
    const recipe: Recipe = {
      ...initial ?? { version: 1, id: newId() }, name: name.trim(), servings, minutes: number(minutes) || undefined,
      ingredients: parseIngredients(ingredients, initial?.ingredients), steps: parseSteps(steps, initial?.steps),
      perServing: Object.values(nutrition).some(value => value !== undefined) ? { ...initial?.perServing, ...nutrition } : undefined,
    }
    save({ ...record, recipes: upsert(record.recipes, recipe) })
    if (initial) navigate()
    else navigate({ kind: 'recipe', id: recipe.id }, 'replace')
  }
  const fact = (key: keyof typeof facts, label: string) => <View style={styles.grow}>
    <Field label={label} inputMode="decimal" value={facts[key]} onChangeText={value => setFacts({ ...facts, [key]: value })} />
  </View>
  return <Page title={initial ? 'Edit recipe' : 'New recipe'} onBack={() => navigate()}
    footer={<Action title="Save recipe" icon="check" disabled={!name.trim()} onPress={submit} />}>
    <Field label="Name" value={name} onChangeText={setName} placeholder="Chicken rice bowl" />
    <Stepper label={servings === 1 ? 'Serving' : 'Servings'} value={servings} change={setServings} />
    <Field label="Ingredients, one per line" multiline style={{ minHeight: 170 }} value={ingredients} onChangeText={setIngredients}
      placeholder={'400 g chicken breast, diced\n150 g rice\nsalt'} />
    <Field label="Method, one step per line" multiline style={{ minHeight: 170 }} value={steps} onChangeText={setSteps}
      placeholder={'Simmer the rice for 12 min\nFry the chicken for 8 min'} />
    <Text style={styles.detail}>A time in a step, like 12 min, becomes a timer when you cook.</Text>
    <Field label="Total time (min)" inputMode="numeric" value={minutes} onChangeText={setMinutes} />
    <View style={{ gap: 10 }}>
      <Text style={styles.strong}>Per serving, if you know it</Text>
      <View style={styles.row}>{fact('kcal', 'Calories')}{fact('proteinG', 'Protein (g)')}</View>
      <View style={styles.row}>{fact('carbsG', 'Carbs (g)')}{fact('fatG', 'Fat (g)')}</View>
    </View>
  </Page>
}
