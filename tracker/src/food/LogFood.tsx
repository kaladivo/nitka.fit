import { useState } from 'react'
import { Text, View } from 'react-native'
import { portion } from '../../../shared/food'
import type { FoodEntry, Nutrition } from '../../../shared/types'
import DateField from '../DateField'
import { id as newId, timestamp, upsert } from '../record'
import { Action, Field, Page, Row, styles } from '../ui'
import { finishCooking } from './cooking'
import type { FoodProps } from './Food'
import { Gone } from './Meals'
import { eatenAt, merge, recentFoods, recipeOf, type FoodPage } from './model'
import { Chips, Choice } from './parts'
import { clockTime, nutritionText, number } from './text'

const text = (values: Nutrition) => ({
  kcal: String(values.kcal ?? ''), proteinG: String(values.proteinG ?? ''), carbsG: String(values.carbsG ?? ''), fatG: String(values.fatG ?? ''),
})
type Known = Nutrition & { name: string; recipeId?: string }
const portions = [[0.5, '½'], [1, '1'], [1.5, '1½'], [2, '2']] as const

export function LogFood({ record, save, navigate, offerUndo, page }: FoodProps & { page: Extract<FoodPage, { kind: 'log' }> }) {
  const live = record.food.find(f => f.id === page.id)
  const [initial] = useState(live)
  const meal = record.meals.find(m => m.id === (initial?.plannedMealId ?? page.mealId))
  const [recipeId, setRecipeId] = useState(meal?.recipeId ?? page.recipeId)
  const recipe = recipeOf(record, { recipeId })
  const [picked, setPicked] = useState(!initial && !!recipe)
  const [name, setName] = useState(initial?.name ?? meal?.name ?? recipe?.name ?? '')
  const [facts, setFacts] = useState(() => text(initial ?? (recipe ? portion(recipe, 1) : {})))
  const [typed, setTyped] = useState<Partial<typeof facts>>({})
  const [servings, setServings] = useState<number | undefined>(initial ? undefined : 1)
  const [at] = useState(() => initial?.eatenAt ?? eatenAt(page.date, meal?.slot))
  const [date, setDate] = useState(at.slice(0, 10))
  const [time, setTime] = useState(at.slice(11, 16))
  if (page.id && !live) return <Gone close={() => navigate()} />
  const clock = clockTime(time)
  const when = new Date(date + 'T' + clock)
  const numeric = Object.values(facts).every(value => !value.trim() || number(value) !== undefined)
  const valid = name.trim() && clock && !Number.isNaN(when.getTime()) && numeric
  function submit() {
    const moved = date !== at.slice(0, 10) || clock !== at.slice(11, 16)
    const entry: FoodEntry = {
      ...initial ?? { version: 1, id: newId(), plannedMealId: meal?.id }, name: name.trim(), eatenAt: moved ? timestamp(when) : at,
      kcal: number(facts.kcal), proteinG: number(facts.proteinG), carbsG: number(facts.carbsG), fatG: number(facts.fatG),
    }
    save({ ...record, food: upsert(record.food, merge(live, initial, entry)) })
    const cooked = page.mealId ?? page.recipeId
    if (cooked) finishCooking(cooked)
    navigate(undefined, 'finish')
  }
  const fact = (key: keyof typeof facts, label: string) => <View style={styles.grow}>
    <Field label={label} inputMode="decimal" value={facts[key]} onChangeText={value => {
      setFacts({ ...facts, [key]: value })
      setTyped({ ...typed, [key]: value })
      setServings(undefined)
    }} />
  </View>
  const query = name.trim().toLowerCase()
  const known = new Map<string, Known>(recentFoods(record.food).map(food => [food.name.toLowerCase(), food]))
  for (const item of record.recipes) known.set(item.name.toLowerCase(), { name: item.name, recipeId: item.id, ...portion(item, 1) })
  function rename(value: string) {
    setName(value)
    if (!picked) return
    setPicked(false)
    setRecipeId(undefined)
    setFacts({ ...text({}), ...typed })
  }
  const choices = initial || meal || picked ? [] : [...known].filter(([key]) => key.includes(query)).slice(0, 4)
  return <Page title={initial ? 'Edit food' : meal && recipe?.perServing ? 'How much did you eat?' : 'Log food'} label="Food" onBack={() => navigate()}
    footer={<>
      {(!numeric || !clock) && <Text accessibilityRole="alert" style={styles.hint}>
        {numeric ? 'Enter the time, like 12:30.' : 'Enter numbers for nutrition, like 650 or 12.5.'}
      </Text>}
      <Action title={initial ? 'Save changes' : 'Log food'} icon="check" disabled={!valid} onPress={submit} />
    </>}>
    {meal && !initial ? <Text style={styles.strong}>{meal.name}</Text>
      : <Field label="What did you eat?" value={name} onChangeText={rename} placeholder="Cheese sandwich" />}
    {choices.length > 0 && <View>
      <Text style={styles.label}>{query ? 'From your record' : 'Recent foods and recipes'}</Text>
      {choices.map(([key, item]) => <Choice key={key} title={item.name} detail={nutritionText({ kcal: item.kcal })} onPress={() => {
        setPicked(true)
        setName(item.name)
        setFacts(text(item))
        setTyped({})
        setRecipeId(item.recipeId)
        setServings(1)
      }} />)}
    </View>}
    {recipe?.perServing && <View style={{ gap: 8 }}>
      <Text style={styles.label}>Servings eaten</Text>
      <Chips options={portions} value={servings} change={value => {
        setServings(value)
        setFacts(text(portion(recipe, value)))
        setTyped({})
      }} />
    </View>}
    <View style={{ gap: 10 }}>
      <View style={styles.row}>{fact('kcal', 'Calories')}{fact('proteinG', 'Protein (g)')}</View>
      <View style={styles.row}>{fact('carbsG', 'Carbs (g)')}{fact('fatG', 'Fat (g)')}</View>
      <Text style={styles.detail}>Leave blank if unsure, or ask your assistant to estimate later.</Text>
    </View>
    <View style={styles.row}>
      <View style={styles.grow}><DateField value={date} onChange={setDate} /></View>
      <View style={styles.grow}><Field label="Time" value={time} onChangeText={setTime} placeholder="12:30" inputMode="numeric" /></View>
    </View>
    {initial && <Row title="Delete entry" icon="trash-2" onPress={() => {
      save({ ...record, food: record.food.filter(f => f.id !== initial.id) })
      offerUndo({ text: 'Deleted ' + initial.name, restore: current => ({ ...current, food: upsert(current.food, initial) }) })
      navigate(undefined, 'finish')
    }} />}
  </Page>
}
