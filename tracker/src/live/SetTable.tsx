import { Fragment, useEffect, useRef, type ComponentRef } from 'react'
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { isWorking } from '../../../shared/workout'
import type { LoggedSet } from '../../../shared/types'
import { setText } from '../record'
import { colors, fonts, Icon, styles as s, Tap, type IconName } from '../ui'
import { Cell } from './Cell'
import { fieldsOf, fieldText, usesHands, type CellEntry, type Field } from './entry'
import type { Reveal } from './Frame'
import { canDrop, clock, warmupsToAdd, type LiveSession, type SetEntry, type Step } from './model'
import { isBest } from './records'
import type { Kind } from './Sheets'

export interface Member {
  step: Step
  previous: LoggedSet[]
  recent: LoggedSet[]
  past: LoggedSet[]
  upcoming: LoggedSet[]
}

export interface SetActions {
  focus: (step: Step, index: number, field: Field) => void
  type: (text: string) => void
  commit: () => void
  log: (step: Step, index: number) => void
  reopen: (item: SetEntry) => void
  edit: (item: SetEntry) => void
  options: (step: Step, index: number) => void
  add: (step: Step, kind: Kind) => void
}

const table = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 50 },
  badge: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center' },
  circle: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  previous: { textAlign: 'center', fontSize: 13, lineHeight: 17, color: colors.muted, fontFamily: fonts.body },
  check: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line },
  under: { position: 'absolute', top: 27, left: 0, right: 0, fontSize: 11, lineHeight: 13, textAlign: 'center', color: colors.muted, fontFamily: fonts.body },
  value: { fontFamily: fonts.display, fontWeight: '600', fontSize: 25, lineHeight: 30, textAlign: 'center', fontVariant: ['tabular-nums'], color: colors.ink },
})

function brief(set?: LoggedSet) {
  if (!set) return '–'
  const load = set.kgPerHand ?? set.kg
  const amount = set.durationSeconds ? clock(set.durationSeconds) : String(set.reps)
  return load == null ? amount + (set.durationSeconds ? '' : ' reps') : load + ' × ' + amount
}

const effort = (set?: LoggedSet) => set?.rir == null || set.durationSeconds ? '' : set.rir + ' left'

const handUnit = (set: LoggedSet, hand: boolean) => (set.kgPerHand != null) === hand || (set.kg ?? set.kgPerHand) == null
  ? undefined : hand ? 'total' : 'per hand'

function Badge({ set, number, active }: { set: LoggedSet; number: number; active?: boolean }) {
  const color = active ? colors.ink : set.isWarmup || set.isDrop ? colors.muted : colors.ink
  return <View style={[table.circle, { backgroundColor: active ? colors.accent : colors.bg }]}>
    {set.isDrop ? <Icon name="corner-down-right" size={16} color={color} />
      : <Text style={[s.strong, { color }]}>{set.isWarmup ? 'W' : number}</Text>}
  </View>
}

function Previous({ set, last, hand }: { set: LoggedSet; last?: LoggedSet; hand: boolean }) {
  const detail = [last && handUnit(last, hand), effort(last)].filter(Boolean).join(' · ')
  return <View style={s.grow}>
    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={table.previous}>{set.isWarmup ? 'Warm-up' : set.isDrop ? 'Drop' : brief(last)}</Text>
    {!!detail && <Text numberOfLines={1} style={[table.previous, { fontSize: 11, lineHeight: 13 }]}>{detail}</Text>}
  </View>
}

const kindName = (set: LoggedSet, number: number) => set.isWarmup ? 'Warm-up' : set.isDrop ? 'Drop set' : 'Set ' + number

export function SetTable({ member, session, current, entry, paused, actions, reveal, grouped }: {
  member: Member; session: LiveSession; current: boolean; entry?: CellEntry; paused: boolean; actions: SetActions; reveal: Reveal['reveal']; grouped?: boolean
}) {
  const { step, previous, recent, past, upcoming } = member
  const hand = usesHands(member)
  const timed = !!step.durationSeconds
  const warmups = warmupsToAdd(step)
  const narrow = useWindowDimensions().width - (grouped ? 22 : 0) < 360
  const load = { width: narrow ? 64 : 82 }
  const amount = { width: narrow ? 60 : 74 }
  const row = useRef<ComponentRef<typeof View>>(null)
  const focused = entry?.slot === step.slot ? entry.index : undefined
  const shown = focused ?? (current ? 0 : undefined)
  useEffect(() => { if (shown !== undefined) reveal(row.current) }, [shown, step.logged.length, step.slot, reveal])
  let number = 0
  let reference = 0
  const prior = (set: LoggedSet, done?: boolean) => {
    const position = done ? recent.indexOf(set) : reference
    if (!done && isWorking(set)) reference++
    return isWorking(set) && position >= 0 ? previous[position] : undefined
  }

  const logged = step.logged.map((item, i) => {
    const { set, exercise, index } = item
    const name = session.exercises![exercise].name
    if (isWorking(set)) number++
    if (recent.includes(set)) reference = recent.indexOf(set) + 1
    const before = step.logged[i - 1]?.set.completedAt
    const rested = !grouped && before && set.completedAt ? Math.round((Date.parse(set.completedAt) - Date.parse(before)) / 1000) : 0
    const best = recent.includes(set) && isBest(set, [...past, ...recent.slice(0, recent.indexOf(set))])
    const title = kindName(set, number)
    const unit = handUnit(set, hand)
    return <View key={set.id ?? exercise + '-' + index}>
      {rested > 0 && rested < 3600 && <View aria-label={clock(rested) + ' between sets'} style={[s.row, { gap: 8, height: 16 }]}>
        <View style={[s.grow, { height: 1, backgroundColor: colors.line }]} />
        <Text style={[s.label, { fontSize: 11, lineHeight: 15 }]}>{clock(rested)}</Text>
        <View style={[s.grow, { height: 1, backgroundColor: colors.line }]} />
      </View>}
      {name !== step.name && <Text style={s.detail}>{name}</Text>}
      <View style={table.row}>
        <Tap label={`Edit ${name} ${title.toLowerCase()}, ${setText(set)}${best ? ', new best' : ''}`} onPress={() => actions.edit(item)}
          style={{ ...table.row, flex: 1 }}>
          <View style={table.badge}><Badge set={set} number={number} /></View>
          {best ? <View style={[s.row, { flex: 1, gap: 4, justifyContent: 'center' }]}>
            <Icon name="award" size={15} color={colors.warning} />
            <Text style={[table.previous, { color: colors.warning, fontWeight: '600' }]}>Best</Text>
          </View> : <Previous set={set} last={prior(set, true)} hand={hand} />}
          <View style={load}>
            <Text numberOfLines={1} style={table.value}>{fieldText(set, 'load') || '–'}</Text>
            {unit && <Text style={table.under}>{unit}</Text>}
          </View>
          <View style={amount}>
            <Text numberOfLines={1} style={table.value}>{fieldText(set, set.durationSeconds ? 'time' : 'reps')}</Text>
            {!!effort(set) && <Text style={table.under}>{effort(set)}</Text>}
          </View>
        </Tap>
        <Tap label={`Undo ${name} ${title.toLowerCase()}, ${setText(set)}`} selected onPress={() => actions.reopen(item)} style={s.touch}>
          <View style={[table.check, { backgroundColor: colors.ink, borderColor: colors.ink }]}><Icon name="check" size={21} color={colors.bg} /></View>
        </Tap>
      </View>
    </View>
  })

  const pending = upcoming.map((set, index) => {
    if (isWorking(set)) number++
    const title = (grouped ? step.name + ' ' : '') + kindName(set, number)
    const active = current && index === 0
    const mine = entry?.slot === step.slot && entry.index === index ? entry : undefined
    const unit = handUnit(set, hand)
    return <View key={index} ref={index === shown ? row : undefined} style={table.row}>
      <Tap label={title + ' options'} onPress={() => actions.options(step, index)} style={table.badge}><Badge set={set} number={number} active={active} /></Tap>
      <Previous set={set} last={prior(set)} hand={hand} />
      {fieldsOf(set).map(field => <View key={field} style={field === 'load' ? load : amount}>
        <Cell row={title} field={field} text={mine?.field === field ? mine.text : fieldText(set, field)} focused={mine?.field === field}
          fresh={mine?.fresh} active={active} suffix={field === 'load' ? unit : undefined}
          focus={() => actions.focus(step, index, field)} change={actions.type} blur={actions.commit} />
      </View>)}
      <Tap label={`${set.durationSeconds ? 'Log without timer, ' : 'Log '}${step.name} ${kindName(set, number).toLowerCase()}, ${setText(set)}`} disabled={paused} onPress={() => actions.log(step, index)} style={s.touch}>
        <View style={[table.check, active && { borderColor: colors.ink }]}><Icon name="check" size={21} color={active ? colors.ink : colors.muted} /></View>
      </Tap>
    </View>
  })

  const add = (title: string, icon: IconName, kind: Kind) => <Tap label={title} onPress={() => actions.add(step, kind)}
    style={{ ...s.row, minHeight: 44, gap: 6, paddingRight: 8 }}>
    <Icon name={icon} size={16} /><Text style={[s.strong, { fontSize: 15 }]}>{title}</Text>
  </Tap>
  const heading = [s.label, { textAlign: 'center' as const }]
  return <View style={{ gap: 2 }}>
    <View style={[table.row, s.rule, { minHeight: 24 }]}>
      <Text style={[heading, { width: 36 }]}>Set</Text>
      <Text style={[heading, s.grow]}>Last</Text>
      <Text style={[heading, load]}>{hand ? 'kg/hand' : 'kg'}</Text>
      <Text style={[heading, amount]}>{timed ? 'Time' : 'Reps'}</Text>
      <View style={{ width: 40 }} />
    </View>
    {logged}
    <Fragment key="pending">{pending}</Fragment>
    <View style={[s.row, { gap: 16 }]}>
      {add('Add set', 'plus', 'work')}
      {canDrop(step) ? add('Add drop set', 'corner-down-right', 'drop')
        : !step.done && upcoming.some(isWorking) && add(warmups > 1 ? `Add ${warmups} warm-ups` : 'Add warm-up', 'chevrons-up', 'warmup')}
    </View>
  </View>
}
