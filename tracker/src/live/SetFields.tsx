import { useLayoutEffect, useRef, useState, type ComponentRef } from 'react'
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native'
import type { LoggedSet } from '../../../shared/types'
import { setText } from '../record'
import { Action, colors, fonts, Icon, styles as s, Tap } from '../ui'
import { numeric, running, type LiveSession, type SetEntry, type Step } from './model'

export function draft(set: LoggedSet) {
  return {
    load: String(set.kgPerHand ?? set.kg ?? ''), reps: String(set.reps), rir: String(set.rir ?? ''),
    warm: !!set.isWarmup, hand: set.kgPerHand != null,
  }
}

export type Draft = ReturnType<typeof draft>

export function readSet({ load, reps, rir, warm, hand }: Draft) {
  const values: LoggedSet = { reps: numeric(reps, true) }
  if (load) values[hand ? 'kgPerHand' : 'kg'] = numeric(load)
  if (rir) values.rir = numeric(rir, true)
  if (warm) values.isWarmup = true
  return Object.values(values).some(Number.isNaN) ? undefined : values
}

function unit(perHand: boolean, column: boolean) {
  return perHand === column ? '' : perHand ? 'each' : 'total'
}

type RowDraft = Draft & { edits?: Partial<Draft> }
type Fields = { value: RowDraft; change: (patch: Partial<Draft>) => void }

export function SetInputs({ value, change, row, active, suffix, onFocus }: Fields & { row?: string; active?: boolean; suffix?: string; onFocus?: () => void }) {
  function field(key: 'load' | 'reps' | 'rir', label: string) {
    const decimal = key === 'load'
    const invalid = (value[key] || key === 'reps') && Number.isNaN(numeric(value[key], !decimal))
    return <View style={[decimal && row ? table.load : s.grow, { gap: 7 }]}>
      {!row && <Text style={s.label}>{label}</Text>}
      <TextInput accessibilityLabel={row ? row + ' ' + label : label} inputMode={decimal ? 'decimal' : 'numeric'}
        value={value[key]} onFocus={onFocus} onChangeText={text => change({ [key]: text })} placeholder="–" placeholderTextColor={colors.muted} selectTextOnFocus
        style={[s.field, table.number, { paddingHorizontal: 2, paddingVertical: 0, minHeight: 44 },
          !row && { fontSize: 33, lineHeight: 40, minHeight: 64 },
          row && !active && { backgroundColor: 'transparent', color: value.edits?.[key] == null ? colors.muted : colors.ink },
          !!invalid && { borderColor: colors.warning }]} />
      {decimal && !!suffix && <Text style={table.unit}>{suffix}</Text>}
    </View>
  }
  return <>{field('load', value.hand ? 'kg/hand' : 'kg')}{field('reps', 'Reps')}{field('rir', 'RIR')}</>
}

export function SetOptions({ value, change }: Fields) {
  function toggle(key: 'hand' | 'warm', label: string) {
    const selected = value[key]
    return <Tap label={label} selected={selected} style={{ ...s.row, minHeight: 44, gap: 7 }} onPress={() => change({ [key]: !selected })}>
      <Icon name={selected ? 'check-square' : 'square'} size={18} color={selected ? colors.ink : colors.muted} />
      <Text style={s.body}>{label}</Text>
    </Tap>
  }
  return <>
    <View style={[s.spread, s.rule, { paddingBottom: 6, flexWrap: 'wrap' }]}>
      {toggle('hand', 'Per hand')}{toggle('warm', 'Warm-up')}
    </View>
    {!readSet(value) && <Text style={s.hint}>Use a nonnegative weight and whole numbers for reps and RIR.</Text>}
  </>
}

const table = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 48 },
  load: { ...s.grow, minWidth: 58 },
  number: { fontFamily: fonts.display, fontWeight: '600', fontSize: 24, lineHeight: 29, textAlign: 'center', fontVariant: ['tabular-nums'] },
  label: { ...s.label, textAlign: 'center' },
  index: { width: 40, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 3 },
  unit: { ...s.detail, position: 'absolute', top: '100%', width: '100%', textAlign: 'center', fontSize: 12, lineHeight: 15 },
  previous: { flex: 1.4, textAlign: 'center', fontSize: 13, lineHeight: 17, color: colors.muted, fontFamily: fonts.body },
})

export interface SetRows {
  step: Step
  current: RowDraft
  draftKey: string
  previous: LoggedSet[]
  recent: LoggedSet[]
  pending: (index: number) => RowDraft
  change: (index: number, patch: Partial<Draft>) => void
}

function Previous({ set, hand }: { set?: LoggedSet; hand: boolean }) {
  const kg = set?.kgPerHand ?? set?.kg
  const suffix = unit(set?.kgPerHand != null, hand)
  return <Text style={table.previous}>{!set ? '–' : kg == null ? set.reps + ' reps'
    : kg + ' × ' + set.reps + (suffix && '\n' + suffix)}</Text>
}

function SetResult({ set, suffix }: { set: LoggedSet; suffix?: string }) {
  return <>
    <View style={table.load}>
      <Text style={[s.strong, table.number]}>{set.kgPerHand ?? set.kg ?? '–'}</Text>
      {!!suffix && <Text style={[s.detail, { fontSize: 12, lineHeight: 15, textAlign: 'center' }]}>{suffix}</Text>}
    </View>
    <Text style={[s.strong, s.grow, table.number]}>{set.reps}</Text>
    <Text style={[s.strong, s.grow, table.number]}>{set.rir ?? '–'}</Text>
  </>
}

export function SetTable({ step, session, previous, recent, current, pending, change, edit, group }: SetRows & {
  group?: { current: boolean; previous: boolean; log: () => void; select: () => void }
  session: LiveSession; edit: (item: SetEntry) => void
}) {
  const focused = !group || group.current
  const remaining = Math.max(focused ? 1 : 0, step.sets - step.done)
  const showPrevious = group ? group.previous : previous.length > 0
  const rowStyle = [table.row, group && { gap: 4 }]
  const indexStyle = [table.index, group && { width: 26 }]
  const [limit, setLimit] = useState(20)
  const activeRow = useRef<ComponentRef<typeof View>>(null)
  useLayoutEffect(() => {
    const row = activeRow.current
    if (Platform.OS !== 'web' || !(row instanceof HTMLElement)) return
    // Keep the exercise heading in view on rotation when space permits.
    const exercise = row.closest('[role="group"]')
    if (exercise) {
      const offset = row.getBoundingClientRect().top - exercise.getBoundingClientRect().top
      row.style.scrollMarginTop = 'min(35vh, ' + offset + 'px)'
    }
    row.scrollIntoView({ block: 'nearest' })
  }, [focused, step.logged.length])

  const prior = (index: number) => showPrevious && <Previous set={previous[index]} hand={current.hand} />
  let number = 0
  const completed = step.logged.map(item => {
    const { set, exercise, index } = item
    const name = session.exercises![exercise].name
    const suffix = set.kgPerHand != null || set.kg != null ? unit(set.kgPerHand != null, current.hand) : ''
    const label = set.isWarmup ? 'W' : String(++number)
    return <Tap key={set.id ?? exercise + '-' + index} onPress={() => edit(item)}
      label={'Edit ' + name + ' set ' + label + ', ' + setText(set)} style={group ? { ...s.rule, backgroundColor: colors.ink + '0A' } : s.rule}>
      {name !== step.name && <Text style={s.detail}>{name}</Text>}
      <View style={rowStyle}>
        <View style={indexStyle}>{!group && <Icon name="check" size={15} />}<Text style={s.strong}>{label}</Text></View>
        {prior(recent.indexOf(set))}
        <SetResult set={set} suffix={suffix} />
        {group ? <View style={s.touch}><Icon name="edit-2" size={16} color={colors.muted} /></View>
          : <View style={{ position: 'absolute', right: -5 }}><Icon name="edit-2" size={14} color={colors.muted} /></View>}
      </View>
    </Tap>
  })
  return <View style={{ gap: group ? 1 : 3 }}>
    <View style={[rowStyle, s.rule, { minHeight: 26 }]}>
      <View style={indexStyle}><Text style={table.label}>Set</Text></View>
      {showPrevious && <Text style={[table.label, { flex: 1.4 }]}>Prev</Text>}
      <Text style={[table.label, table.load, current.hand && { fontSize: 10, lineHeight: 12, letterSpacing: 0 }]}>{current.hand ? 'kg/hand' : 'kg'}</Text>
      <Text style={[table.label, s.grow]}>Reps</Text>
      <Text style={[table.label, s.grow]}>RIR</Text>
      {group && <View style={{ width: 40 }} />}
    </View>
    {completed}
    {Array.from({ length: Math.min(limit, remaining) }, (_, i) => {
      const index = step.done + i
      const active = focused && i === 0
      const value = i === 0 ? current : pending(index)
      const suffix = value.load && unit(value.hand, current.hand)
      const label = (group ? step.name + ' ' : '') + (value.warm ? 'Warm-up' : 'Set ' + (index + 1))
      return <View key={index} ref={active ? activeRow : undefined} style={[rowStyle, !!suffix && { paddingBottom: 15 }]}>
        <View style={indexStyle}>
          <View style={!group && active && { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center',
            backgroundColor: colors.accent }}>
            <Text style={[s.strong, !active && { color: colors.muted }]}>{value.warm ? 'W' : index + 1}</Text>
          </View>
        </View>
        {prior(value.warm ? -1 : recent.length + i)}
        <SetInputs row={label} active={active} suffix={suffix} value={value} change={patch => change(index, patch)}
          onFocus={!focused && i === 0 ? group?.select : undefined} />
        {group && (i === 0 ? <Tap label={'Log ' + label} onPress={group.log} disabled={!running(session) || !readSet(value)} style={s.touch}>
          <View style={{ width: 34, height: 34, borderRadius: 9, alignItems: 'center', justifyContent: 'center',
            backgroundColor: active ? colors.accent : 'transparent', borderWidth: active ? 0 : 1, borderColor: colors.line }}>
            <Icon name="check" size={20} color={active ? colors.ink : colors.muted} />
          </View>
        </Tap> : <View style={{ width: 40 }} />)}
      </View>
    })}
    {remaining > limit && <Action title="Show more sets" tone="outline" onPress={() => setLimit(limit + 20)} />}
    {!group && <SetOptions value={current} change={patch => change(step.done, patch)} />}
  </View>
}
