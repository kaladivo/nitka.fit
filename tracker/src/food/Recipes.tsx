import { useState, type ComponentProps } from 'react'
import { Text, View } from 'react-native'
import type { Recipe } from '../../../shared/types'
import { dateText, id as newId, upsert, ymd } from '../record'
import { Action, Field, Icon, Page, Row, styles, Tap } from '../ui'
import type { FoodProps } from './Food'
import { isCooking, servingsCooking } from './cooking'
import { Gone } from './Meals'
import { merge } from './model'
import { Empty, RecipeBody, RecipeFacts, Save, Stepper } from './parts'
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
      <Empty title="No recipes yet">Add one here, or send your assistant a recipe or a photo of your fridge.</Empty>
      <Row title="Connect ChatGPT or Claude" icon="link" onPress={connect} />
    </View>}
  </Page>
}

export function RecipePage({ record, save, navigate, id }: FoodProps & { id: string }) {
  const recipe = record.recipes.find(r => r.id === id)
  const [servings, setServings] = useState(servingsCooking(id) ?? recipe?.servings ?? 1)
  const [confirm, setConfirm] = useState(false)
  if (!recipe) return <Gone close={() => navigate()} />
  const upcoming = [...new Set(record.meals.filter(m => m.recipeId === id && !m.proposed && m.date >= ymd()).map(m => m.date))].sort().map(date => dateText(date))
  return <Page title={recipe.name} onBack={() => navigate()} action={
    <Tap label="Edit" onPress={() => navigate({ kind: 'edit-recipe', id })} style={{ ...styles.row, minHeight: 44, gap: 7 }}>
      <Icon name="edit-2" size={16} /><Text style={styles.strong}>Edit</Text>
    </Tap>
  } footer={confirm ? <>
    <Text style={styles.body}>Delete this recipe? Planned meals keep their name, without ingredients. Logged food stays.</Text>
    <Action title="Delete recipe" tone="danger" onPress={() => {
      save({ ...record, recipes: record.recipes.filter(r => r.id !== id) })
      navigate()
    }} />
    <Action title="Keep recipe" tone="outline" onPress={() => setConfirm(false)} />
  </> : <>
    <Action title="Plan this meal" icon="calendar" onPress={() => navigate({ kind: 'plan', date: ymd(), recipeId: id, servings })} />
    <Action title={isCooking(id) ? 'Continue cooking' : 'Cook now'} icon="play" tone="outline"
      onPress={() => navigate({ kind: 'cook', recipeId: id, servings })} />
  </>}>
    <RecipeFacts recipe={recipe} />
    {upcoming.length > 0 && <Text style={styles.detail}>Planned for {upcoming.join(', ')}</Text>}
    <Stepper value={servings} change={setServings} />
    <RecipeBody recipe={recipe} factor={servings / recipe.servings} />
    {!confirm && <Row title="Delete recipe" icon="trash-2" onPress={() => setConfirm(true)} />}
  </Page>
}

const text = (value?: number) => String(value ?? '')

/** Grows with its text and keeps a spare line, because iOS scrolls to a new line before the field has grown. A hidden copy is measured, since the field itself reports its own height back. */
function Lines(props: ComponentProps<typeof Field>) {
  const [height, setHeight] = useState(0)
  return <View>
    <Field {...props} multiline scrollEnabled={false} style={{ minHeight: Math.max(170, height + 50) }} />
    <Text aria-hidden onLayout={event => setHeight(event.nativeEvent.layout.height)}
      style={[styles.field, { position: 'absolute', left: 0, right: 0, opacity: 0, pointerEvents: 'none' }]}>{props.value + ' '}</Text>
  </View>
}

export function EditRecipe({ record, save, navigate, id }: FoodProps & { id?: string }) {
  const live = record.recipes.find(r => r.id === id)
  const [initial] = useState(live)
  const [name, setName] = useState(initial?.name ?? '')
  const [servings, setServings] = useState(initial?.servings ?? 2)
  const [minutes, setMinutes] = useState(text(initial?.minutes))
  const [ingredients, setIngredients] = useState(initial?.ingredients.map(ingredientLine).join('\n') ?? '')
  const [steps, setSteps] = useState(initial?.steps.map(stepLine).join('\n') ?? '')
  const [facts, setFacts] = useState({
    kcal: text(initial?.perServing?.kcal), proteinG: text(initial?.perServing?.proteinG),
    carbsG: text(initial?.perServing?.carbsG), fatG: text(initial?.perServing?.fatG),
  })
  const draft = JSON.stringify([name, servings, minutes, ingredients, steps, facts])
  const [saved] = useState(draft)
  const [leaving, setLeaving] = useState(false)
  if (id && !live) return <Gone close={() => navigate()} />
  const valid = [minutes, ...Object.values(facts)].every(value => !value.trim() || number(value) !== undefined)
  const nutrition = merge(live?.perServing ?? {}, initial?.perServing ?? {}, { kcal: number(facts.kcal), proteinG: number(facts.proteinG), carbsG: number(facts.carbsG), fatG: number(facts.fatG) })
  function submit() {
    const recipe: Recipe = {
      ...initial ?? { version: 1, id: newId() }, name: name.trim(), servings, minutes: number(minutes) || undefined,
      ingredients: parseIngredients(ingredients, initial?.ingredients), steps: parseSteps(steps, initial?.steps),
      perServing: Object.values(nutrition).some(value => value !== undefined) ? nutrition : undefined,
    }
    save({ ...record, recipes: upsert(record.recipes, merge(live, initial, recipe)) })
    if (initial) navigate()
    else navigate({ kind: 'recipe', id: recipe.id }, 'replace')
  }
  const fact = (key: keyof typeof facts, label: string) => <View style={styles.grow}>
    <Field label={label} inputMode="decimal" value={facts[key]} onChangeText={value => setFacts({ ...facts, [key]: value })} />
  </View>
  return <Page title={initial ? 'Edit recipe' : 'New recipe'} label="Food" onBack={() => draft === saved ? navigate() : setLeaving(true)}
    footer={leaving ? <>
      <Text style={styles.body}>Leave without saving this recipe?</Text>
      <Action title="Discard changes" tone="danger" onPress={() => navigate()} />
      <Action title="Keep editing" tone="outline" onPress={() => setLeaving(false)} />
    </> : <Save title="Save recipe" disabled={!name.trim()} onPress={submit}
      problem={!valid && 'Enter numbers for time and nutrition, like 30 or 12.5.'} />}>
    <Field label="Name" value={name} onChangeText={setName} placeholder="Chicken rice bowl" />
    <Stepper value={servings} change={setServings} />
    <Lines label="Ingredients, one per line" value={ingredients} onChangeText={setIngredients}
      placeholder={'400 g chicken breast, diced\n150 g rice\nsalt'} />
    <Lines label="Method, one step per line" value={steps} onChangeText={setSteps}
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
