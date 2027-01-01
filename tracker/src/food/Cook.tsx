import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ScrollView, Text, View, type ScrollViewInstance } from 'react-native'
import { ingredientText } from '../../../shared/food'
import { Progress } from '../live/Frame'
import { clock } from '../live/model'
import { stayAwake } from '../platform'
import { ymd } from '../record'
import { Action, colors, Icon, styles, Tap, useDesktop } from '../ui'
import { cooking, finishCooking, startTimer, stopTimer } from './cooking'
import type { FoodProps } from './Food'
import { Gone } from './Meals'
import { recipeOf, type FoodPage } from './model'
import { Ingredients } from './parts'
import { mentioned } from './text'

export default function Cook({ record, navigate, page }: FoodProps & { page: Extract<FoodPage, { kind: 'cook' }> }) {
  const desktop = useDesktop()
  const recipe = recipeOf(record, page)
  const meal = record.meals.find(m => m.id === page.mealId)
  const key = page.mealId ?? page.recipeId
  const [session] = useState(() => cooking(key))
  const [step, setStep] = useState(session.step)
  const [showAll, setShowAll] = useState(false)
  const [now, setNow] = useState(Date.now)
  const scroll = useRef<ScrollViewInstance>(null)
  const offsets = useRef<number[]>([])
  const ticking = [...session.timers.values()].some(timer => timer.end > now)
  useLayoutEffect(() => stayAwake(), [])
  useEffect(() => {
    if (!ticking) return
    const interval = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(interval)
  }, [ticking])
  if (!recipe) return <Gone close={() => navigate()} />
  const { steps, ingredients } = recipe
  const factor = (meal?.servings || recipe.servings) / recipe.servings
  const last = step >= steps.length - 1

  function go(next: number) {
    session.step = next
    setStep(next)
    setShowAll(false)
    scroll.current?.scrollTo({ y: Math.max(0, (offsets.current[next] ?? 0) - 24), animated: true })
  }
  function start(index: number, seconds: number) {
    startTimer(session, index, seconds)
    setNow(Date.now())
  }
  function stop(index: number) {
    stopTimer(session.timers, index)
    setNow(Date.now())
  }
  function finish() {
    finishCooking(key)
    navigate({ kind: 'log', mealId: meal?.id, recipeId: page.recipeId, date: meal && meal.date < ymd() ? meal.date : ymd() }, 'replace')
  }
  const elsewhere = [...session.timers].filter(([index]) => index !== step)
  return <View style={[styles.grow, desktop && { width: '100%', maxWidth: 820, alignSelf: 'center' }]}>
    <View style={{ paddingHorizontal: 22, paddingTop: 12, gap: 10 }}>
      <View style={styles.spread}>
        <Tap label="Leave cooking" onPress={() => navigate()} style={{ ...styles.touch, marginLeft: -9 }}><Icon name="chevron-down" size={25} /></Tap>
        <Text numberOfLines={1} style={[styles.strong, styles.grow, { textAlign: 'center' }]}>{recipe.name}</Text>
        <Tap label="Ingredients" expanded={showAll} onPress={() => setShowAll(!showAll)} style={{ ...styles.touch, marginRight: -9 }}><Icon name="list" size={23} /></Tap>
      </View>
      <Progress ratio={(step + 1) / Math.max(steps.length, 1)} />
    </View>
    {elsewhere.map(([index, { end }]) => <Tap key={index} label={'Go to step ' + (index + 1)} onPress={() => go(index)}
      style={{ ...styles.spread, minHeight: 48, paddingHorizontal: 22, backgroundColor: end > now ? colors.paper : colors.accent }}>
      <Text style={styles.strong}>Step {index + 1}</Text>
      <Text style={[styles.strong, { fontVariant: ['tabular-nums'] }]}>{end > now ? clock(Math.ceil((end - now) / 1000)) : 'Time’s up'}</Text>
    </Tap>)}
    <ScrollView ref={scroll} contentContainerStyle={{ padding: 22, gap: 26, flexGrow: 1 }}>
      {showAll && <Ingredients items={ingredients} factor={factor} />}
      {!steps.length && <><Text style={styles.body}>This recipe has no steps yet.</Text><Ingredients items={ingredients} factor={factor} /></>}
      {steps.map((item, index) => {
        const active = index === step
        const timer = session.timers.get(index)
        const used = mentioned(item.text, ingredients)
        const body = <View style={[styles.row, { alignItems: 'baseline', gap: 14 }]}>
          <Text style={[styles.heading, { width: 24, color: active ? colors.ink : colors.muted }]}>{index + 1}</Text>
          <Text style={[styles.body, styles.grow, active ? { fontSize: 25, lineHeight: 34, fontWeight: '600', letterSpacing: -0.5 } : { color: colors.muted }]}>
            {item.text}
          </Text>
        </View>
        return <View key={index} onLayout={event => { offsets.current[index] = event.nativeEvent.layout.y }} style={{ gap: 16 }}>
          {active ? body : <Tap label={'Step ' + (index + 1) + ', ' + item.text} onPress={() => go(index)}>{body}</Tap>}
          {active && used.length > 0 && <View style={{ paddingLeft: 38, gap: 4 }}>
            {used.map((ingredient, i) => <Text key={i} style={styles.body}>
              <Text style={styles.strong}>{ingredientText(ingredient, factor)}{ingredient.amount !== undefined && ' '}</Text>{ingredient.name}
              {!!ingredient.notes && ', ' + ingredient.notes}
            </Text>)}
          </View>}
          {active && !!item.timerSeconds && <View style={{ paddingLeft: 38 }}>
            {timer ? <View style={styles.spread}>
              <Text accessibilityRole="timer" style={[styles.title, { fontSize: 58, lineHeight: 62, fontVariant: ['tabular-nums'] }]}>
                {timer.end > now ? clock(Math.ceil((timer.end - now) / 1000)) : 'Time’s up'}
              </Text>
              <Action title={timer.end > now ? 'Cancel' : 'Clear'} tone="outline" onPress={() => stop(index)} />
            </View> : <Action title={'Start ' + clock(item.timerSeconds) + ' timer'} icon="clock" tone="outline"
              onPress={() => start(index, item.timerSeconds!)} />}
          </View>}
        </View>
      })}
    </ScrollView>
    <View style={[styles.row, { paddingHorizontal: 22, paddingVertical: 15, borderTopWidth: 1, borderColor: colors.line }]}>
      <Tap label="Previous step" disabled={!step} onPress={() => go(step - 1)}
        style={{ ...styles.touch, width: 64, height: 64, borderRadius: 13, borderWidth: 1, borderColor: colors.line }}><Icon name="arrow-left" size={24} /></Tap>
      <View style={styles.grow}>{last ? <Action title="Done cooking" icon="check" onPress={finish} />
        : <Action title="Next step" icon="arrow-right" onPress={() => go(step + 1)} />}</View>
    </View>
  </View>
}
