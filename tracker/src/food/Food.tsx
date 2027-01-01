import { useEffect, useState } from 'react'
import { ScrollView, Text, View } from 'react-native'
import { monday, shift } from '../../../shared/dates'
import { byMealTime, dayFood, shoppingList, total } from '../../../shared/food'
import type { FitnessRecord, FoodEntry, Meal } from '../../../shared/types'
import { dateText, ymd } from '../record'
import { Action, colors, fonts, Icon, styles, Tap, useDesktop } from '../ui'
import Cook from './Cook'
import { LogFood } from './LogFood'
import { MealPage, PlanMeal, Suggestions } from './Meals'
import { logged, recipeOf, suggestions, type FoodPage, type Navigate } from './model'
import { EditRecipe, RecipePage, Recipes } from './Recipes'
import Shopping from './Shopping'
import { nutritionText } from './text'

export type FoodProps = {
  record: FitnessRecord
  save: (record: FitnessRecord) => void
  navigate: Navigate
  connect: () => void
  select: (date: string) => void
  offerUndo: (undo: Undo) => void
}
type Undo = { text: string; restore: (record: FitnessRecord) => FitnessRecord; entry?: FoodEntry }

const dayNumber = (date: string) => Number(date.slice(-2))

function calories(entries: FoodEntry[]) {
  const { sum, known } = total(entries, 'kcal')
  return known ? sum.toLocaleString('en') + (known < entries.length ? '+' : '') + '\u00a0kcal' : ''
}

function Circle({ done, suggested, color = colors.muted }: { done?: boolean; suggested?: boolean; color?: string }) {
  return <View style={{ width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center',
    borderWidth: done ? 0 : 1, borderStyle: suggested ? 'dashed' : 'solid', borderColor: color,
    backgroundColor: done ? colors.ink : 'transparent' }}>
    {done && <Icon name="check" size={15} color={colors.bg} />}
  </View>
}

function Line({ title, detail, done, suggested, open, tick }: {
  title: string; detail: string; done?: boolean; suggested?: boolean; open: () => void; tick?: () => void
}) {
  return <View style={[styles.row, { gap: 0 }]}>
    {tick && <Tap label={'Log ' + title} onPress={tick} style={{ ...styles.touch, minHeight: 50 }}><Circle /></Tap>}
    <Tap label={[title, detail, done && 'eaten'].filter(Boolean).join(', ')} onPress={open} style={{ ...styles.row, ...styles.grow, minHeight: 50, gap: 6 }}>
      {!tick && <View style={{ width: 40, marginRight: -6, alignItems: 'center' }}><Circle done={done} suggested={suggested} color={suggested ? colors.muted : colors.line} /></View>}
      <View style={styles.grow}>
        <Text style={[styles.strong, { lineHeight: 20 }]}>{title}</Text>
        {!!detail && <Text style={[styles.detail, { fontSize: 13, lineHeight: 18 }]}>{detail}</Text>}
      </View>
      <Icon name="chevron-right" size={17} color={colors.muted} />
    </Tap>
  </View>
}

function Day({ record, date, navigate, log }: {
  record: FitnessRecord; date: string; navigate: Navigate; log: (meal: Meal) => void
}) {
  const today = date === ymd()
  const meals = record.meals.filter(m => m.date === date).sort(byMealTime)
  const ids = new Set(meals.map(m => m.id))
  const eaten = dayFood(record, date)
  const extras = eaten.filter(f => !f.plannedMealId || !ids.has(f.plannedMealId))
  const empty = !meals.length && !extras.length
  const color = today || meals.length || eaten.length ? colors.ink : colors.muted
  const add = () => navigate({ kind: 'plan', date })
  return <View style={{ ...styles.rule, flexDirection: 'row', gap: 4, paddingVertical: 6 }}>
    <View style={{ width: 48, alignItems: 'center', gap: 4 }}>
      <View accessibilityLabel={today ? 'Today, ' + dateText(date) : dateText(date)}
        style={{ width: 48, height: 49, justifyContent: 'center', alignItems: 'center', borderRadius: 9,
          backgroundColor: today ? colors.accent : 'transparent' }}>
        <Text style={{ ...styles.label, lineHeight: 15, color }}>{dateText(date, { weekday: 'short' })}</Text>
        <Text style={{ fontFamily: fonts.display, fontSize: 28, lineHeight: 28, fontWeight: '700', color }}>{dayNumber(date)}</Text>
      </View>
    </View>
    <View style={empty ? undefined : [styles.grow, { justifyContent: 'center' }]}>
      {meals.map(meal => {
        const entries = record.food.filter(f => f.plannedMealId === meal.id)
        const recipe = recipeOf(record, meal)
        const here = entries.filter(f => f.eatenAt.slice(0, 10) === date)
        const facts = here.length ? calories(here) || 'Eaten · calories not set'
          : entries.length ? 'Eaten ' + dateText(entries[0].eatenAt.slice(0, 10))
          : [meal.servings === 0 && 'Leftovers', nutritionText({ kcal: recipe?.perServing?.kcal })].filter(Boolean).join(' · ')
        return <Line key={meal.id} title={meal.name} done={entries.length > 0} suggested={meal.proposed}
          detail={[meal.proposed && 'Suggested', meal.slot && meal.slot[0].toUpperCase() + meal.slot.slice(1), facts].filter(Boolean).join(' · ')}
          open={() => navigate({ kind: 'meal', id: meal.id })}
          tick={!entries.length && !meal.proposed && date <= ymd() ? () => log(meal) : undefined} />
      })}
      {extras.map(entry => <Line key={entry.id} title={entry.name} done
        detail={entry.eatenAt.slice(11, 16) + ' · ' + (calories([entry]) || 'Calories not set')}
        open={() => navigate({ kind: 'log', id: entry.id, date })} />)}
    </View>
    {empty && <Text style={[styles.detail, { alignSelf: 'center' }]}>{today ? 'Nothing planned today' : ''}</Text>}
    <Tap label={'Plan a meal on ' + dateText(date)} onPress={add}
      style={{ ...styles.touch, height: 49, ...(empty && { flexGrow: 1, alignItems: 'flex-end', paddingRight: 10 }) }}>
      <Icon name="plus" color={today ? colors.ink : colors.muted} size={20} />
    </Tap>
  </View>
}

function Today({ record, navigate }: { record: FitnessRecord; navigate: Navigate }) {
  const entries = dayFood(record, ymd())
  const { sum, known } = total(entries, 'kcal')
  const missing = entries.length - known
  const partial = (['proteinG', 'carbsG', 'fatG'] as const).some(key => ![0, entries.length].includes(total(entries, key).known))
  const macros = nutritionText(Object.fromEntries((['proteinG', 'carbsG', 'fatG'] as const).flatMap(key => {
    const value = total(entries, key)
    return value.known ? [[key, Math.round(value.sum)]] : []
  })))
  return <View style={[styles.rule, { paddingVertical: 14, gap: 12 }]}>
    <View style={[styles.spread, { flexWrap: 'wrap' }]}>
      <View style={{ flexGrow: 1 }}>
        <Text style={styles.label}>Logged today</Text>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
          <Text style={[styles.title, { fontSize: 54, lineHeight: 58, fontVariant: ['tabular-nums'] }]}>
            {known ? sum.toLocaleString('en') : entries.length ? '–' : '0'}
          </Text>
          <Text style={styles.strong}>kcal</Text>
        </View>
      </View>
      <Action title="Log food" icon="plus" onPress={() => navigate({ kind: 'log', date: ymd() })} />
    </View>
    {(!!macros || missing > 0) && <View>
      {!!macros && <Text style={styles.detail}>{partial && 'At least '}{macros}</Text>}
      {missing > 0 && <Text style={styles.detail}>{missing === 1 ? '1 item without calories' : missing + ' items without calories'}</Text>}
    </View>}
  </View>
}

function Shortcut({ icon, title, detail, onPress }: {
  icon: 'shopping-cart' | 'book'; title: string; detail: string; onPress: () => void
}) {
  return <Tap label={title + ', ' + detail} onPress={onPress}
    style={{ ...styles.row, ...styles.grow, minHeight: 64, gap: 10, paddingVertical: 10 }}>
    <Icon name={icon} size={20} />
    <View style={styles.grow}>
      <Text style={styles.strong}>{title}</Text>
      <Text style={styles.detail}>{detail}</Text>
    </View>
  </Tap>
}

function Week({ record, save, navigate, connect, date, select, offerUndo }: FoodProps & { date: string }) {
  const desktop = useDesktop()
  const start = monday(date)
  const end = shift(start, 6)
  const short = (value: string) => dateText(value, { day: 'numeric', month: 'short' }).replace(' ', '\u00a0')
  const current = start === monday(ymd())
  const list = shoppingList(record, start)
  const left = list.filter(line => !line.done).length
  const proposed = suggestions(record).length
  const log = (meal: Meal) => {
    const entry = logged(record, meal)
    save({ ...record, food: [...record.food, entry] })
    offerUndo({ text: 'Logged ' + entry.name, entry, restore: current => ({ ...current, food: current.food.filter(f => f.id !== entry.id) }) })
  }
  const heading = <View style={{ ...styles.spread, paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.ink }}>
    <Text accessibilityRole="header" style={[styles.title, styles.grow, desktop ? styles.desktopTitle : { fontSize: 39, lineHeight: 42 }]}>
      {start.slice(0, 7) === end.slice(0, 7) ? dayNumber(start) : short(start)}–{short(end)}
    </Text>
    {!current && <Tap label="Today" onPress={() => select(ymd())} style={styles.touch}><Text style={styles.strong}>Today</Text></Tap>}
    {[-1, 1].map(n => <Tap key={n} label={n < 0 ? 'Previous week' : 'Next week'} style={styles.touch} onPress={() => select(shift(date, n * 7))}>
      <Icon name={n < 0 ? 'chevron-left' : 'chevron-right'} size={23} />
    </Tap>)}
  </View>
  const shortcuts = <View style={[styles.row, styles.rule]}>
    <Shortcut icon="shopping-cart" title="Shopping" detail={!list.length ? '0 items' : left ? left + ' to buy' : 'All done'}
      onPress={() => navigate({ kind: 'shopping', date: start })} />
    <Shortcut icon="book" title="Recipes" detail={record.recipes.length + ' saved'} onPress={() => navigate({ kind: 'recipes' })} />
  </View>
  const review = proposed > 0 && <Tap label="Review suggested meals" onPress={() => navigate({ kind: 'suggestions' })}
    style={{ ...styles.row, padding: 14, marginVertical: 10, backgroundColor: colors.paper, borderRadius: 12 }}>
    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent }} />
    <View style={styles.grow}>
      <Text style={styles.label}>Meal suggestions</Text>
      <Text style={styles.strong}>{proposed === 1 ? 'Review 1 meal' : 'Review ' + proposed + ' meals'}</Text>
    </View>
    <Icon name="chevron-right" />
  </Tap>
  const agenda = Array.from({ length: 7 }, (_, i) => shift(start, i)).map(day =>
    <Day key={day} record={record} date={day} navigate={navigate} log={log} />)
  const intro = !record.meals.length && <View style={{ gap: 7, paddingTop: 18 }}>
    <Text style={styles.strong}>Plan your first meals</Text>
    <Text style={styles.detail}>Choose + to add a meal, or ask your assistant to suggest a week.</Text>
    <Tap label="Connect ChatGPT or Claude" style={{ ...styles.row, minHeight: 44, gap: 8 }} onPress={connect}>
      <Icon name="link" size={17} /><Text style={styles.strong}>Connect ChatGPT or Claude</Text>
    </Tap>
  </View>
  return <ScrollView contentContainerStyle={desktop ? styles.desktopPage : { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 22 }}>
    {desktop ? <>
      {heading}
      <View style={styles.columns}>
        <View style={styles.grow}>{review}{agenda}</View>
        <View style={styles.aside}><View><Today record={record} navigate={navigate} />{shortcuts}</View>{intro}</View>
      </View>
    </> : <><Today record={record} navigate={navigate} />{shortcuts}{heading}{review}{agenda}{intro}</>}
  </ScrollView>
}

function UndoBar({ undo, edit, restore }: { undo: Undo; edit?: (entry: FoodEntry) => void; restore: () => void }) {
  return <View style={{ backgroundColor: colors.ink, paddingHorizontal: 20 }}>
    <View style={[styles.spread, { minHeight: 56 }]}>
      <Text accessibilityRole="alert" numberOfLines={1} style={[styles.strong, styles.grow, { color: colors.bg }]}>{undo.text}</Text>
      {undo.entry && edit && <Tap label="Edit entry" onPress={() => edit(undo.entry!)} style={styles.touch}>
        <Text style={[styles.strong, { color: colors.bg }]}>Edit</Text>
      </Tap>}
      <Tap label="Undo" onPress={restore} style={styles.touch}><Text style={[styles.strong, { color: colors.bg }]}>Undo</Text></Tap>
    </View>
  </View>
}

function Content({ page, ...props }: FoodProps & { page?: FoodPage; date: string }) {
  switch (page?.kind) {
    case 'meal': return <MealPage {...props} id={page.id} />
    case 'plan': return <PlanMeal {...props} page={page} />
    case 'suggestions': return <Suggestions {...props} />
    case 'recipes': return <Recipes {...props} />
    case 'recipe': return <RecipePage {...props} id={page.id} />
    case 'edit-recipe': return <EditRecipe {...props} id={page.id} />
    case 'shopping': return <Shopping {...props} initial={page.date} />
    case 'cook': return <Cook {...props} page={page} />
    case 'log': return <LogFood {...props} page={page} />
    default: return <Week {...props} />
  }
}

export default function Food(props: Omit<FoodProps, 'offerUndo'> & { page?: FoodPage; date: string }) {
  const [undo, offerUndo] = useState<Undo>()
  useEffect(() => {
    if (!undo) return
    const timeout = setTimeout(() => offerUndo(undefined), 6000)
    return () => clearTimeout(timeout)
  }, [undo])
  return <View style={styles.grow}>
    <Content {...props} offerUndo={offerUndo} />
    {undo && <UndoBar undo={undo} edit={props.page ? undefined : entry => {
      offerUndo(undefined)
      props.navigate({ kind: 'log', id: entry.id, date: props.date })
    }} restore={() => {
      props.save(undo.restore(props.record))
      offerUndo(undefined)
    }} />}
  </View>
}
