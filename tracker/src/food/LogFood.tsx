import { useState } from 'react'
import { Text, View } from 'react-native'
import { portion } from '../../../shared/food'
import type { FoodEntry, Nutrition } from '../../../shared/types'
import DateField from '../DateField'
import { id as newId, timestamp, upsert } from '../record'
import { Action, Field, Page, Row, styles } from '../ui'
import type { FoodProps } from './Food'
import { Gone } from './Meals'
import { eatenAt, recentFoods, recipeOf, type FoodPage } from './model'
import { Chips } from './parts'
import { nutritionText, number } from './text'

const text = (values: Nutrition) => ({
  kcal: String(values.kcal ?? ''), proteinG: String(values.proteinG ?? ''), carbsG: String(values.carbsG ?? ''), fatG: String(values.fatG ?? ''),
})
const portions = [[0.5, '½'], [1, '1'], [1.5, '1½'], [2, '2']] as const

export function LogFood({ record, save, navigate, page }: FoodProps & { page: Extract<FoodPage, { kind: 'log' }> }) {
  const initial = record.food.find(f => f.id === page.id)
  const meal = record.meals.find(m => m.id === (initial?.plannedMealId ?? page.mealId))
  const recipe = recipeOf(record, { recipeId: meal?.recipeId ?? page.recipeId })
  const [name, setName] = useState(initial?.name ?? meal?.name ?? recipe?.name ?? '')
  const [facts, setFacts] = useState(() => text(initial ?? (recipe ? portion(recipe, 1) : {})))
  const [servings, setServings] = useState<number | undefined>(initial ? undefined : 1)
  const [at] = useState(() => initial?.eatenAt ?? eatenAt(page.date, meal?.slot))
  const [date, setDate] = useState(at.slice(0, 10))
  const [time, setTime] = useState(at.slice(11, 16))
  if (page.id && !initial) return <Gone close={() => navigate()} />
  const when = new Date(date + 'T' + time)
  const valid = name.trim() && /^\d\d:\d\d$/.test(time) && !Number.isNaN(when.getTime()) &&
    Object.values(facts).every(value => !value.trim() || number(value) !== undefined)
  function submit() {
    const moved = date !== at.slice(0, 10) || time !== at.slice(11, 16)
    const entry: FoodEntry = {
      ...initial ?? { version: 1, id: newId(), plannedMealId: meal?.id }, name: name.trim(), eatenAt: moved ? timestamp(when) : at,
      kcal: number(facts.kcal), proteinG: number(facts.proteinG), carbsG: number(facts.carbsG), fatG: number(facts.fatG),
    }
    save({ ...record, food: upsert(record.food, entry) })
    navigate(undefined, 'finish')
  }
  const fact = (key: keyof typeof facts, label: string) => <View style={styles.grow}>
    <Field label={label} inputMode="decimal" value={facts[key]} onChangeText={value => {
      setFacts({ ...facts, [key]: value })
      setServings(undefined)
    }} />
  </View>
  const recent = !initial && !meal && !recipe && !name ? recentFoods(record.food) : []
  return <Page title={initial ? 'Edit food' : meal || recipe ? 'How much did you eat?' : 'Log food'} onBack={() => navigate()}
    footer={<Action title={initial ? 'Save changes' : 'Log food'} icon="check" disabled={!valid} onPress={submit} />}>
    <Field label="What did you eat?" value={name} onChangeText={setName} placeholder="Cheese sandwich" />
    {recent.length > 0 && <View>
      <Text style={styles.label}>Recent</Text>
      {recent.map(item => <Row key={item.name} title={item.name} detail={nutritionText({ kcal: item.kcal }) || 'Calories not set'} onPress={() => {
        setName(item.name)
        setFacts(text(item))
      }} />)}
    </View>}
    {recipe?.perServing && <View style={{ gap: 8 }}>
      <Text style={styles.label}>Servings eaten</Text>
      <Chips options={portions} value={servings} change={value => {
        setServings(value)
        setFacts(text(portion(recipe, value)))
      }} />
    </View>}
    <View style={{ gap: 10 }}>
      <View style={styles.row}>{fact('kcal', 'Calories')}{fact('proteinG', 'Protein (g)')}</View>
      <View style={styles.row}>{fact('carbsG', 'Carbs (g)')}{fact('fatG', 'Fat (g)')}</View>
      <Text style={styles.detail}>Not sure? Leave it empty, or ask your assistant for an estimate later.</Text>
    </View>
    <View style={styles.row}>
      <View style={styles.grow}><DateField value={date} onChange={setDate} /></View>
      <View style={styles.grow}><Field label="Time" value={time} onChangeText={setTime} placeholder="12:30" /></View>
    </View>
    {initial && <Row title="Delete entry" icon="trash-2" onPress={() => {
      save({ ...record, food: record.food.filter(f => f.id !== initial.id) })
      navigate(undefined, 'finish')
    }} />}
  </Page>
}
