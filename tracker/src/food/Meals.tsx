import { useState } from 'react'
import { Text, View } from 'react-native'
import { byMealTime, slots } from '../../../shared/food'
import type { Meal, Recipe } from '../../../shared/types'
import DateField from '../DateField'
import { dateText, id, upsert } from '../record'
import { Action, colors, Field, Icon, Page, Row, styles, Tap } from '../ui'
import type { FoodProps } from './Food'
import { accept, merge, recipeOf, suggestions, type FoodPage } from './model'
import { isCooking } from './cooking'
import { Chips, Choice, RecipeBody, RecipeFacts, ServingsToCook } from './parts'
import { nutritionText } from './text'

const slotOptions = slots.map(slot => [slot, slot[0].toUpperCase() + slot.slice(1)] as const)
const facts = (recipe?: Recipe, leftovers = false) => [
  leftovers ? 'Leftovers' : recipe?.minutes && recipe.minutes + ' min', nutritionText({ kcal: recipe?.perServing?.kcal }),
].filter(Boolean).join(' · ')

export function Gone({ close }: { close: () => void }) {
  return <Page title="Not found" onBack={close}><Text style={styles.detail}>This is no longer in your record.</Text></Page>
}

export function MealPage({ record, save, navigate, offerUndo, id }: FoodProps & { id: string }) {
  const meal = record.meals.find(m => m.id === id)
  const close = () => navigate()
  if (!meal) return <Gone close={close} />
  const recipe = recipeOf(record, meal)
  const servings = meal.servings ?? recipe?.servings ?? 1
  const leftovers = servings === 0
  const eaten = record.food.filter(f => f.plannedMealId === meal.id)
  const remove = () => {
    save({ ...record, meals: record.meals.filter(m => m.id !== meal.id) })
    offerUndo({ text: 'Removed ' + meal.name, restore: current => ({ ...current, meals: upsert(current.meals, meal) }) })
    close()
  }
  const cook = recipe && !leftovers && !eaten.length
  const footer = meal.proposed ? <>
    <Action title="Add to plan" icon="check" onPress={() => { save({ ...record, meals: accept(record.meals, [meal]) }); close() }} />
    <Action title="Decline" tone="outline" onPress={remove} />
  </> : <>
    {cook && <Action title={isCooking(meal.id) ? 'Continue cooking' : 'Start cooking'} icon="play"
      onPress={() => navigate({ kind: 'cook', recipeId: recipe.id, mealId: meal.id })} />}
    <Action title={eaten.length ? 'Log another portion' : 'Log as eaten'} icon={eaten.length ? 'plus' : 'check'}
      tone={cook || eaten.length ? 'outline' : 'accent'} onPress={() => navigate({ kind: 'log', mealId: meal.id, date: meal.date })} />
  </>
  return <Page title={meal.name} label={[dateText(meal.date), meal.slot].filter(Boolean).join(' · ')} onBack={close} footer={footer}>
    {meal.proposed && <Text style={styles.strong}>Suggested. It stays off your shopping list until you add it.</Text>}
    {!!meal.notes && <Text style={styles.body}>{meal.notes}</Text>}
    {eaten.length > 0 && <View>
      <Text style={styles.label}>Eaten</Text>
      {eaten.map(entry => <Row key={entry.id} title={nutritionText({ kcal: entry.kcal }) || 'Calories not set'}
        detail={dateText(entry.eatenAt.slice(0, 10)) + ' · ' + entry.eatenAt.slice(11, 16)}
        onPress={() => navigate({ kind: 'log', id: entry.id, date: meal.date })} />)}
    </View>}
    {recipe ? <>
      <RecipeFacts recipe={leftovers ? { ...recipe, minutes: undefined } : recipe} />
      <ServingsToCook value={servings} change={value => save({ ...record, meals: upsert(record.meals, { ...meal, servings: value }) })} />
      {!leftovers && <RecipeBody recipe={recipe} factor={servings / recipe.servings} />}
    </> : <Text style={styles.detail}>{meal.recipeId ? 'This meal’s recipe was deleted.' : 'No recipe linked.'} Choose one to add its ingredients to your shopping list.</Text>}
    <View>
      {!recipe && <Row title="Choose a recipe" icon="book" onPress={() => navigate({ kind: 'plan', id: meal.id, date: meal.date })} />}
      {recipe && <Row title="View recipe" icon="book" onPress={() => navigate({ kind: 'recipe', id: recipe.id })} />}
      <Row title="Edit or move" icon="edit-2" onPress={() => navigate({ kind: 'plan', id: meal.id, date: meal.date })} />
      {!meal.proposed && <Row title="Remove from plan" icon="trash-2" onPress={remove} />}
    </View>
  </Page>
}

export function PlanMeal({ record, save, navigate, select, page }: FoodProps & { page: Extract<FoodPage, { kind: 'plan' }> }) {
  const live = record.meals.find(m => m.id === page.id)
  const [initial] = useState(live)
  const [recipeId, setRecipeId] = useState(initial?.recipeId ?? page.recipeId)
  const recipe = recipeOf(record, { recipeId })
  const [name, setName] = useState(initial?.name ?? recipe?.name ?? '')
  const [date, setDate] = useState(initial?.date ?? page.date)
  const [slot, setSlot] = useState(initial ? initial.slot : 'dinner')
  const [servings, setServings] = useState(initial ? initial.servings : page.servings ?? recipe?.servings)
  const query = name === initial?.name ? '' : name.trim().toLowerCase()
  const matches = recipe ? [] : record.recipes.filter(r => r.name.toLowerCase().includes(query))
    .sort((a, b) => a.name.localeCompare(b.name)).slice(0, query ? 5 : 8)
  if (page.id && !live) return <Gone close={() => navigate()} />
  const validDate = /^\d{4}-\d\d-\d\d$/.test(date)
  function submit() {
    const meal: Meal = { ...initial ?? { version: 1, id: id() }, date, slot, name: name.trim(), recipeId, servings: recipe ? servings : undefined }
    save({ ...record, meals: upsert(record.meals, merge(live, initial, meal)) })
    select(date)
    if (initial) navigate()
    else navigate(undefined, 'finish')
  }
  return <Page title={initial ? 'Edit meal' : 'Plan a meal'} label={initial ? undefined : dateText(validDate ? date : page.date)} onBack={() => navigate()}
    footer={<Action title={initial ? 'Save changes' : 'Add to plan'} icon="check" disabled={!name.trim() || !validDate} onPress={submit} />}>
    <View style={{ gap: 8 }}>
      <Field label="Meal" value={name} onChangeText={setName} placeholder="Chicken rice bowl" />
      {recipe ? <View style={[styles.row, { minHeight: 44 }]}>
        <Icon name="book" size={17} />
        <Text style={[styles.detail, styles.grow]}>Using recipe {recipe.name}</Text>
        <Tap label="Unlink recipe" onPress={() => setRecipeId(undefined)} style={styles.touch}><Icon name="x" size={18} /></Tap>
      </View> : matches.length > 0 && <View>
        <Text style={[styles.label, { marginTop: 8 }]}>Your recipes</Text>
        {matches.map(item => <Choice key={item.id} title={item.name} detail={facts(item)} onPress={() => {
          setRecipeId(item.id)
          setName(item.name)
          setServings(item.servings)
        }} />)}
      </View>}
      {!record.recipes.length && (initial || !name) && <Row title="New recipe" icon="plus" onPress={() => navigate({ kind: 'edit-recipe' })} />}
    </View>
    <Chips options={slotOptions} value={slot} change={value => setSlot(slot === value ? undefined : value)} />
    {recipe && <View style={{ gap: 8 }}>
      <ServingsToCook value={servings ?? recipe.servings} change={setServings} />
      {servings !== 0 && <Text style={styles.detail}>Eating leftovers? Set this to 0.</Text>}
    </View>}
    <DateField value={date} onChange={setDate} />
  </Page>
}

export function Suggestions({ record, save, navigate, offerUndo }: FoodProps) {
  const meals = suggestions(record).sort(byMealTime)
  const close = () => navigate()
  function take(accepted: Meal[]) {
    save({ ...record, meals: accept(record.meals, accepted) })
    if (accepted.length === meals.length) close()
  }
  function decline(meal: Meal) {
    save({ ...record, meals: record.meals.filter(m => m.id !== meal.id) })
    offerUndo({ text: 'Declined ' + meal.name, restore: current => ({ ...current, meals: upsert(current.meals, meal) }) })
    if (meals.length === 1) close()
  }
  if (!meals.length) return <Page title="Meal suggestions" onBack={close}>
    <Text style={styles.detail}>No suggestions waiting.</Text>
  </Page>
  return <Page title="Meal suggestions" label={meals.length + (meals.length === 1 ? ' meal' : ' meals')} onBack={close}
    footer={meals.length > 1 && <Action title={'Add all ' + meals.length + ' meals'} icon="check" onPress={() => take(meals)} />}>
    <Text style={styles.body}>Suggested meals stay off your shopping list until you add them.</Text>
    <View>{meals.map((meal, i) => {
      const detail = [meal.slot && meal.slot[0].toUpperCase() + meal.slot.slice(1), facts(recipeOf(record, meal), meal.servings === 0)].filter(Boolean).join(' · ')
      return <View key={meal.id}>
        {meals[i - 1]?.date !== meal.date && <Text style={[styles.label, { paddingTop: i ? 22 : 0, paddingBottom: 4 }]}>{dateText(meal.date)}</Text>}
        <View style={[styles.row, styles.rule, { gap: 4 }]}>
          <Tap label={[meal.name, detail].filter(Boolean).join(', ')} onPress={() => navigate({ kind: 'meal', id: meal.id })}
            style={{ ...styles.grow, minHeight: 64, justifyContent: 'center', paddingVertical: 10 }}>
            <Text style={styles.strong}>{meal.name}</Text>
            <Text style={styles.detail}>{detail}</Text>
          </Tap>
          <Tap label={'Decline ' + meal.name} onPress={() => decline(meal)} style={{ ...styles.touch, width: 48, height: 48 }}>
            <Icon name="x" color={colors.muted} />
          </Tap>
          <Tap label={'Add ' + meal.name} onPress={() => take([meal])}
            style={{ ...styles.touch, width: 48, height: 48, borderWidth: 1, borderColor: colors.line, borderRadius: 9 }}>
            <Icon name="check" />
          </Tap>
        </View>
      </View>
    })}</View>
  </Page>
}
