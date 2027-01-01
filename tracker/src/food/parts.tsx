import type { ReactNode } from 'react'
import { Text, View } from 'react-native'
import type { Ingredient, Recipe } from '../../../shared/types'
import { Action, colors, Icon, styles, Tap } from '../ui'
import { nutritionText, quantity } from './text'

export function Chips<T extends string | number>({ options, value, change }: {
  options: readonly (readonly [T, string])[]; value?: T; change: (value: T) => void
}) {
  return <View style={[styles.row, { gap: 8 }]}>
    {options.map(([key, label]) => <Tap key={key} label={label} selected={value === key} onPress={() => change(key)}
      style={{ ...styles.grow, ...styles.touch, borderWidth: 1, borderRadius: 9,
        borderColor: value === key ? colors.ink : colors.line, backgroundColor: value === key ? colors.ink : 'transparent' }}>
      <Text numberOfLines={1} style={[styles.detail, { color: value === key ? colors.bg : colors.ink }]}>{label}</Text>
    </Tap>)}
  </View>
}

export function Stepper({ suffix = '', value, change, min = 1, zero }: {
  suffix?: string; value: number; change: (value: number) => void; min?: number; zero?: string
}) {
  return <View style={[styles.spread, styles.rule, { paddingBottom: 10 }]}>
    <Text style={[styles.strong, styles.grow]}>{value || !zero ? (value === 1 ? 'Serving' : 'Servings') + suffix : zero}</Text>
    <View style={[styles.row, { gap: 4 }]}>
      <Tap label={'Fewer servings' + suffix} disabled={value <= min} onPress={() => change(Math.max(min, Math.ceil(value) - 1))} style={styles.touch}>
        <Icon name="minus" />
      </Tap>
      <Text style={[styles.heading, { minWidth: 34, textAlign: 'center', fontVariant: ['tabular-nums'] }]}>{value}</Text>
      <Tap label={'More servings' + suffix} onPress={() => change(Math.floor(value) + 1)} style={styles.touch}><Icon name="plus" /></Tap>
    </View>
  </View>
}

export const ServingsToCook = (props: { value: number; change: (value: number) => void }) =>
  <Stepper suffix=" to cook" zero="Leftovers · nothing to buy" min={0} {...props} />

export function Choice({ title, detail, onPress }: { title: string; detail?: string; onPress: () => void }) {
  return <Tap label={['Use ' + title, detail].filter(Boolean).join(', ')} style={{ ...styles.row, ...styles.rule, minHeight: 48, paddingVertical: 8 }} onPress={onPress}>
    <Text style={[styles.body, styles.grow]}>{title}</Text>
    {!!detail && <Text style={styles.detail}>{detail}</Text>}
    <Icon name="plus" size={17} />
  </Tap>
}

/** A problem takes the button's place at the same height, so the page never moves under the keyboard. */
export function Save({ problem, ...action }: { title: string; disabled: boolean; onPress: () => void; problem: string | false }) {
  if (!problem) return <Action icon="check" {...action} />
  return <View style={{ minHeight: 57, justifyContent: 'center' }}><Text accessibilityRole="alert" style={styles.hint}>{problem}</Text></View>
}

export function Ingredients({ items, factor = 1 }: { items: Ingredient[]; factor?: number }) {
  return <View>{items.map((item, i) => <View key={i} style={[styles.row, styles.rule, { paddingVertical: 11, alignItems: 'baseline' }]}>
    <Text style={[styles.strong, { width: 84, fontVariant: ['tabular-nums'] }]}>{item.amount !== undefined && quantity(item.amount * factor, item.unit)}</Text>
    <Text style={[styles.body, styles.grow]}>{item.name}
      {!!item.notes && <Text style={styles.detail}>{'  ' + item.notes}</Text>}
    </Text>
  </View>)}</View>
}

export function RecipeBody({ recipe, factor = 1 }: { recipe: Recipe; factor?: number }) {
  return <>
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>Ingredients</Text>
      <Ingredients items={recipe.ingredients} factor={factor} />
    </View>
    <View style={{ gap: 12 }}>
      <Text style={styles.label}>Method</Text>
      {recipe.steps.map((step, i) => <View key={i} style={[styles.row, { alignItems: 'baseline' }]}>
        <Text style={[styles.strong, { width: 20 }]}>{i + 1}</Text>
        <Text style={[styles.body, styles.grow]}>{step.text}</Text>
      </View>)}
    </View>
    {!!recipe.notes && <Text style={styles.detail}>{recipe.notes}</Text>}
  </>
}

export function RecipeFacts({ recipe }: { recipe: Recipe }) {
  const nutrition = nutritionText(recipe.perServing)
  return <View style={{ gap: 3 }}>
    {!!recipe.minutes && <Text style={styles.strong}>{recipe.minutes} min</Text>}
    <Text style={styles.detail}>{nutrition ? nutrition + ' per serving' : 'Nutrition not set'}</Text>
  </View>
}

export function Empty({ title, children }: { title: string; children: ReactNode }) {
  return <View style={{ gap: 7, paddingVertical: 12 }}>
    <Text style={styles.strong}>{title}</Text>
    <Text style={styles.detail}>{children}</Text>
  </View>
}
