import { useLayoutEffect, useRef, useState } from 'react'
import { Text, View } from 'react-native'
import { monday, shift } from '../../../shared/dates'
import { base, findLine, shoppingId, shoppingList, type ShoppingLine } from '../../../shared/food'
import type { ShoppingItem } from '../../../shared/types'
import { Progress } from '../live/Frame'
import { stayAwake } from '../platform'
import { dateText, upsert } from '../record'
import { colors, Field, Icon, Page, Row, styles, Tap } from '../ui'
import type { FoodProps } from './Food'
import { recipeOf } from './model'
import { Empty } from './parts'
import { ingredient, quantity } from './text'

function Item({ line, toggle, remove }: { line: ShoppingLine; toggle: () => void; remove?: () => void }) {
  const { name, unit, need, remaining, done, partial, meals, item } = line
  const started = !done && remaining < need
  const amount = done ? need && quantity(need, unit) : remaining && quantity(remaining, unit)
  const detail = [started && 'Have ' + quantity(need - remaining, unit), typeof item?.extra === 'number' && meals.length > 0 && 'Includes ' + quantity(item.extra, item.unit) + ' extra',
    partial && (item?.extra === true ? 'Plus your extra' : 'Plus more (no amount)'), meals.join(', ')].filter(Boolean).join(' · ')
  return <View style={[styles.row, styles.rule, { gap: 0 }]}>
    <Tap label={[name, amount && (started ? amount + ' more' : amount), !done && detail, done ? 'done' : 'to buy'].filter(Boolean).join(', ')} selected={done} onPress={toggle}
      style={{ ...styles.row, ...styles.grow, minHeight: 62, paddingVertical: 10, gap: 14 }}>
      <View style={{ width: 28, height: 28, borderRadius: 8, borderWidth: done ? 0 : 1.5, borderColor: colors.muted,
        backgroundColor: done ? colors.ink : colors.paper, alignItems: 'center', justifyContent: 'center' }}>
        {done && <Icon name="check" size={19} color={colors.bg} />}
      </View>
      <View style={styles.grow}>
        <Text style={[styles.strong, { fontSize: 18, lineHeight: 24 }, done && { color: colors.muted, textDecorationLine: 'line-through' }]}>{name}</Text>
        {!done && !!detail && <Text style={styles.detail}>{detail}</Text>}
      </View>
      {!!amount && <Text style={[styles.strong, { fontVariant: ['tabular-nums'] }, done && { color: colors.muted }]}>{amount}{started && ' more'}</Text>}
    </Tap>
    {remove && <Tap label={(meals.length ? 'Remove extra ' : 'Remove ') + name} onPress={remove} style={styles.touch}><Icon name="x" size={17} color={colors.muted} /></Tap>}
  </View>
}

export default function Shopping({ record, save, navigate, offerUndo, initial }: FoodProps & { initial: string }) {
  const [week, setWeek] = useState(monday(initial))
  const [draft, setDraft] = useState('')
  const before = useRef(new Map<string, ShoppingItem['got']>())
  useLayoutEffect(() => stayAwake(), [])
  const list = shoppingList(record, week)
  const left = list.filter(line => !line.done)
  const done = list.filter(line => line.done)
  const aisles = Map.groupBy(left, line => line.aisle ?? 'Other')
  const names = [...aisles.keys()].sort((a, b) => Number(a === 'Other') - Number(b === 'Other') || a.localeCompare(b))
  const planned = record.meals.filter(m => monday(m.date) === week && m.servings !== 0)
  const unlisted = planned.filter(m => !m.proposed && !recipeOf(record, m))
  const suggested = planned.filter(m => m.proposed).length

  function put(name: string, unit: string | undefined, patch: Pick<ShoppingItem, 'extra' | 'got'>, item?: ShoppingItem) {
    const next: ShoppingItem = { ...item ?? { version: 1, id: shoppingId(week, name, unit), weekStart: week, name, unit }, ...patch }
    save({ ...record, shopping: next.extra || next.got ? upsert(record.shopping, next) : record.shopping.filter(s => s.id !== next.id) })
  }
  function toggle(line: ShoppingLine) {
    const unit = line.item?.unit ?? line.unit
    if (!line.done) before.current.set(line.id, line.item?.got)
    const got = line.done ? before.current.get(line.id) : line.need ? line.need / base(1, unit).amount : true
    put(line.name, unit, { got }, line.item)
  }
  function add() {
    if (!draft.trim()) return
    const { name, notes, amount, unit } = ingredient(draft.trim(), list)
    const line = findLine(list, week, { name, amount, unit })
    const stored = line?.item?.unit ?? line?.unit ?? unit
    const before = line?.item?.extra
    const added = typeof before === 'number' ? before : 0
    const extra = amount ? added + base(amount, unit).amount / base(1, stored).amount : before ?? true
    // A ticked line reopens for the new item. Otherwise what is already bought still counts.
    const got = typeof line?.item?.got === 'number' && (amount || !line.done) ? line.item.got : undefined
    put(line?.name ?? [name, notes].filter(Boolean).join(', '), stored, { extra, got }, line?.item)
    setDraft('')
  }
  function remove({ name, unit, meals, item }: ShoppingLine) {
    put(name, unit, { extra: undefined, got: meals.length ? item?.got : undefined }, item)
    offerUndo({ text: (meals.length ? 'Removed extra ' : 'Removed ') + name, restore: current => ({ ...current, shopping: upsert(current.shopping, item!) }) })
  }
  const row = (line: ShoppingLine) => <Item key={line.id} line={line} toggle={() => toggle(line)}
    remove={line.item?.extra ? () => remove(line) : undefined} />

  return <Page title="Shopping" onBack={() => navigate()} action={<View style={[styles.row, { gap: 0 }]}>
    <Tap label="Previous week" onPress={() => setWeek(shift(week, -7))} style={styles.touch}><Icon name="chevron-left" /></Tap>
    <Text style={styles.label}>{dateText(week, { day: 'numeric', month: 'short' })}–{dateText(shift(week, 6), { day: 'numeric', month: 'short' })}</Text>
    <Tap label="Next week" onPress={() => setWeek(shift(week, 7))} style={styles.touch}><Icon name="chevron-right" /></Tap>
  </View>}>
    {list.length > 0 && <View style={{ gap: 8 }}>
      <Text style={styles.strong}>{left.length ? left.length + ' to buy · ' + done.length + ' done' : 'Nothing left to buy'}</Text>
      <Progress ratio={done.length / list.length} />
    </View>}
    <View style={[styles.row, { alignItems: 'flex-end' }]}>
      <View style={styles.grow}><Field label="Add an item" value={draft} onChangeText={setDraft} placeholder="Dish soap"
        returnKeyType="done" submitBehavior={draft.trim() ? 'submit' : 'blurAndSubmit'} blurOnSubmit={!draft.trim()} onSubmitEditing={add} /></View>
      <Tap label="Add item" disabled={!draft.trim()} onPress={add}
        style={{ ...styles.touch, width: 49, height: 49, borderRadius: 9, backgroundColor: colors.ink }}><Icon name="plus" color={colors.bg} /></Tap>
    </View>
    {names.map(name => <View key={name}>
      {names.length > 1 && <Text accessibilityRole="header" style={styles.label}>{name}</Text>}
      {aisles.get(name)!.map(row)}
    </View>)}
    {!list.length && <Empty title="Nothing to buy this week">Plan a meal with a recipe to list its ingredients, or add items above.</Empty>}
    {unlisted.length > 0 && <Text style={styles.detail}>No recipe for {unlisted.map(m => m.name).join(', ')}. Add anything you need for {unlisted.length === 1 ? 'it' : 'them'} above.</Text>}
    {suggested > 0 && <Row title={suggested === 1 ? '1 suggested meal isn’t included' : suggested + ' suggested meals aren’t included'}
      detail={suggested === 1 ? 'Add it to your plan to include its ingredients' : 'Add them to your plan to include their ingredients'} onPress={() => navigate({ kind: 'suggestions' })} />}
    {done.length > 0 && <View>
      <Text accessibilityRole="header" style={styles.label}>Done</Text>
      {done.map(row)}
    </View>}
  </Page>
}
