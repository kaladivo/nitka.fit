import { useEffect, useLayoutEffect, useState } from 'react'
import { ScrollView, Text, View } from 'react-native'
import { duration } from '../../../shared/format'
import { Progress } from '../live/Frame'
import { clock } from '../live/model'
import { stayAwake } from '../platform'
import { ymd } from '../record'
import { Action, colors, Icon, styles, Tap, useDesktop } from '../ui'
import { cooking, startTimer, stopTimer } from './cooking'
import type { FoodProps } from './Food'
import { Gone } from './Meals'
import { recipeOf, type FoodPage } from './model'
import { Ingredients } from './parts'
import { hasAmount, mentioned, quantity } from './text'

export default function Cook({ record, navigate, page }: FoodProps & { page: Extract<FoodPage, { kind: 'cook' }> }) {
  const desktop = useDesktop()
  const recipe = recipeOf(record, page)
  const meal = record.meals.find(m => m.id === page.mealId)
  const key = page.mealId ?? page.recipeId
  const [session] = useState(() => cooking(key, page.servings))
  const [place, setStep] = useState(session.step)
  const [showAll, setShowAll] = useState(false)
  const [now, setNow] = useState(Date.now)
  const ticking = [...session.timers.values()].some(timer => timer.end > now)
  useLayoutEffect(() => stayAwake(), [])
  useEffect(() => {
    if (!ticking) return
    const interval = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(interval)
  }, [ticking])
  if (!recipe) return <Gone close={() => navigate()} />
  const { steps, ingredients } = recipe
  const servings = meal?.servings || page.servings || recipe.servings
  const factor = servings / recipe.servings
  const step = Math.min(place, Math.max(steps.length - 1, 0))
  const last = step >= steps.length - 1

  function go(next: number) {
    session.step = next
    setStep(next)
    setShowAll(false)
  }
  function start(index: number, seconds: number) {
    startTimer(session, index, seconds)
    setNow(Date.now())
  }
  function stop(index: number) {
    stopTimer(session.timers, index)
    setNow(Date.now())
  }
  const finish = () => navigate({ kind: 'log', mealId: meal?.id, recipeId: page.recipeId, date: meal?.date ?? ymd() })
  const elsewhere = [...session.timers].filter(([index]) => showAll || index !== step)
  return <View style={[styles.grow, desktop && { width: '100%', maxWidth: 820, alignSelf: 'center' }]}>
    <View style={{ paddingHorizontal: 22, paddingTop: 12, gap: 10 }}>
      <View style={styles.spread}>
        <Tap label="Leave cooking" onPress={() => navigate()} style={{ ...styles.touch, marginLeft: -9 }}><Icon name="chevron-down" size={25} /></Tap>
        <Text numberOfLines={1} style={[styles.strong, styles.grow, { textAlign: 'center' }]}>{recipe.name}</Text>
        <Tap label="Ingredients" expanded={showAll} onPress={() => setShowAll(!showAll)} style={{ ...styles.touch, marginRight: -9 }}>
          <Icon name={showAll ? 'x' : 'list'} size={23} />
        </Tap>
      </View>
      <Progress ratio={(step + 1) / Math.max(steps.length, 1)} />
    </View>
    {elsewhere.length > 0 && <View style={{ marginTop: 10 }}>{elsewhere.map(([index, { end }]) => {
      const left = end > now ? clock(Math.ceil((end - now) / 1000)) : 'Time’s up'
      return <View key={index}
        style={[styles.row, { gap: 0, paddingLeft: 22, paddingRight: end > now ? 22 : 13, backgroundColor: end > now ? colors.paper : colors.accent }]}>
        <Tap label={'Go to step ' + (index + 1) + ', ' + left} onPress={() => go(index)} style={{ ...styles.spread, ...styles.grow, minHeight: 52 }}>
          <Text style={styles.strong}>Step {index + 1}</Text>
          <Text style={[styles.strong, { fontVariant: ['tabular-nums'] }]}>{left}</Text>
        </Tap>
        {end <= now && <Tap label={'Clear timer for step ' + (index + 1)} onPress={() => stop(index)} style={{ ...styles.touch, marginLeft: 8 }}>
          <Icon name="x" size={20} />
        </Tap>}
      </View>
    })}</View>}
    <ScrollView key={showAll ? 'ingredients' : step} contentContainerStyle={{ padding: 22, gap: 26, flexGrow: 1 }}>
      {!steps.length && <Text style={styles.body}>This recipe has no steps yet.</Text>}
      {showAll || !steps.length ? <Ingredients items={ingredients} factor={factor} /> : steps.slice(step).map((item, offset) => {
        const index = step + offset
        const active = !offset
        const timer = session.timers.get(index)
        const used = mentioned(item.text, ingredients)
        const body = <View style={[styles.row, { alignItems: 'baseline', gap: 14 }]}>
          <Text style={[styles.heading, { minWidth: 24, color: active ? colors.ink : colors.muted }]}>{index + 1}</Text>
          <Text style={[styles.body, styles.grow, active ? { fontSize: 25, lineHeight: 34, fontWeight: '600', letterSpacing: -0.5 } : { color: colors.muted }]}>
            {item.text}
          </Text>
        </View>
        if (!active) return <Tap key={index} label={'Step ' + (index + 1) + ', ' + item.text} onPress={() => go(index)}>{body}</Tap>
        return <View key={index} style={{ gap: 16 }}>
          {body}
          {factor !== 1 && hasAmount(item.text) && <Text style={[styles.detail, { paddingLeft: 38 }]}>
            Cooking {servings} {servings === 1 ? 'serving' : 'servings'}. Amounts in this step are for {recipe.servings}.
          </Text>}
          {used.length > 0 && <View style={{ paddingLeft: 38, gap: 4 }}>
            {used.map((ingredient, i) => <Text key={i} style={styles.body}>
              <Text style={styles.strong}>{ingredient.amount !== undefined && quantity(ingredient.amount * factor, ingredient.unit) + ' '}</Text>{ingredient.name}
              {!!ingredient.notes && ', ' + ingredient.notes}
            </Text>)}
          </View>}
          {!!item.timerSeconds && <View style={{ paddingLeft: 38, gap: 4 }}>
            {timer ? <View style={styles.spread}>
              <Text accessibilityRole="timer" style={[styles.title, { fontSize: 58, lineHeight: 62, fontVariant: ['tabular-nums'] }]}>
                {timer.end > now ? clock(Math.ceil((timer.end - now) / 1000)) : 'Time’s up'}
              </Text>
              <Action title={timer.end > now ? 'Cancel' : 'Clear'} tone="outline" onPress={() => stop(index)} />
            </View> : <Action title={'Start ' + duration(item.timerSeconds) + ' timer'} icon="clock" tone="outline"
              onPress={() => start(index, item.timerSeconds!)} />}
            {timer && timer.end > now && <Text style={styles.detail}>Keep Nitka open to hear the timer.</Text>}
          </View>}
        </View>
      })}
    </ScrollView>
    <View style={[styles.row, { paddingHorizontal: 22, paddingVertical: 15, borderTopWidth: 1, borderColor: colors.line }]}>
      <Tap label="Previous step" disabled={!step} onPress={() => go(step - 1)}
        style={{ ...styles.touch, width: 64, height: 57, borderRadius: 13, borderWidth: 1, borderColor: colors.line }}><Icon name="arrow-left" size={24} /></Tap>
      <View style={styles.grow}>{showAll ? <Action title={'Back to step ' + (step + 1)} onPress={() => setShowAll(false)} /> : last ? <Action title="Done cooking" icon="check" onPress={finish} />
        : <Action title="Next step" icon="arrow-right" onPress={() => go(step + 1)} />}</View>
    </View>
  </View>
}
