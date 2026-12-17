import { useLayoutEffect, useRef, useState, type ComponentRef } from 'react'
import { StyleSheet, Text, TextInput, View } from 'react-native'
import type { LoggedSet } from '../../../shared/types'
import { setText } from '../record'
import { Action, colors, fonts, Icon, styles as s, Tap } from '../ui'
import { numeric, type LiveSession, type SetEntry, type Step } from './model'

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

export function SetInputs({ value, change, row, active, suffix }: Fields & { row?: string; active?: boolean; suffix?: string }) {
  function field(key: 'load' | 'reps' | 'rir', label: string) {
    const decimal = key === 'load'
    const invalid = (value[key] || key === 'reps') && Number.isNaN(numeric(value[key], !decimal))
    return <View style={[s.grow, { gap: 7 }]}>
      {!row && <Text style={s.label}>{label}</Text>}
      <TextInput accessibilityLabel={row ? row + ' ' + label : label} inputMode={decimal ? 'decimal' : 'numeric'}
        value={value[key]} onChangeText={text => change({ [key]: text })} placeholder="–" placeholderTextColor={colors.muted} selectTextOnFocus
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
  number: { fontFamily: fonts.display, fontWeight: '600', fontSize: 24, lineHeight: 29, textAlign: 'center', fontVariant: ['tabular-nums'] },
  label: { ...s.label, textAlign: 'center' },
  index: { width: 40, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 3 },
  unit: { ...s.detail, position: 'absolute', top: '100%', width: '100%', textAlign: 'center', fontSize: 12, lineHeight: 15 },
  previous: { flex: 1.4, textAlign: 'center', fontSize: 13, lineHeight: 17, color: colors.muted, fontFamily: fonts.body },
})

export interface SetRows {
  step: Step
  previous: LoggedSet[]
  recent: LoggedSet[]
  pending: (index: number) => RowDraft
  change: (index: number, patch: Partial<Draft>) => void
}

export function SetColumns({ hand, previous, numbered }: { hand: boolean; previous: boolean; numbered?: boolean }) {
  return <View style={[table.row, numbered && s.rule, { minHeight: numbered ? 28 : 22 }]}>
    {numbered && <Text style={[table.label, { width: 40 }]}>Set</Text>}
    {previous && <Text style={[table.label, { flex: 1.4 }]}>Prev</Text>}
    <Text style={[table.label, s.grow, hand && { fontSize: 10, letterSpacing: 0 }]}>{hand ? 'kg/hand' : 'kg'}</Text>
    <Text style={[table.label, s.grow]}>Reps</Text>
    <Text style={[table.label, s.grow]}>RIR</Text>
  </View>
}

export function Previous({ set, hand }: { set?: LoggedSet; hand: boolean }) {
  const kg = set?.kgPerHand ?? set?.kg
  const suffix = unit(set?.kgPerHand != null, hand)
  return <Text style={table.previous}>{!set ? '–' : kg == null ? set.reps + ' reps'
    : kg + ' × ' + set.reps + (suffix && '\n' + suffix)}</Text>
}

export function SetResult({ set, suffix }: { set: LoggedSet; suffix?: string }) {
  return <>
    <View style={s.grow}>
      <Text style={[s.strong, table.number]}>{set.kgPerHand ?? set.kg ?? '–'}</Text>
      {!!suffix && <Text style={[s.detail, { fontSize: 12, lineHeight: 15, textAlign: 'center' }]}>{suffix}</Text>}
    </View>
    <Text style={[s.strong, s.grow, table.number]}>{set.reps}</Text>
    <Text style={[s.strong, s.grow, table.number]}>{set.rir ?? '–'}</Text>
  </>
}

export function SetTable({ step, session, previous, recent, pending, change, edit }: SetRows & {
  session: LiveSession; edit: (item: SetEntry) => void
}) {
  const remaining = Math.max(1, step.sets - step.done)
  const showPrevious = previous.length > 0
  const current = pending(step.done)
  const [limit, setLimit] = useState(20)
  const activeRow = useRef<ComponentRef<typeof View>>(null)
  useLayoutEffect(() => {
    const row = activeRow.current
    if (row instanceof HTMLElement) row.scrollIntoView({ block: 'nearest' })
  }, [step.logged.length])

  const prior = (index: number) => showPrevious && <Previous set={previous[index]} hand={current.hand} />
  let number = 0
  const completed = step.logged.map(item => {
    const { set, exercise, index } = item
    const name = session.exercises![exercise].name
    const suffix = set.kgPerHand != null || set.kg != null ? unit(set.kgPerHand != null, current.hand) : ''
    const label = set.isWarmup ? 'W' : String(++number)
    return <Tap key={set.id ?? exercise + '-' + index} onPress={() => edit(item)}
      label={'Edit ' + name + ' set ' + label + ', ' + setText(set)} style={s.rule}>
      {name !== step.name && <Text style={s.detail}>{name}</Text>}
      <View style={table.row}>
        <View style={table.index}><Icon name="check" size={15} /><Text style={s.strong}>{label}</Text></View>
        {prior(recent.indexOf(set))}
        <SetResult set={set} suffix={suffix} />
        <View style={{ position: 'absolute', right: -5 }}><Icon name="chevron-right" size={16} color={colors.muted} /></View>
      </View>
    </Tap>
  })
  return <View style={{ gap: 3 }}>
    <SetColumns numbered previous={showPrevious} hand={current.hand} />
    {completed}
    {Array.from({ length: Math.min(limit, remaining) }, (_, i) => {
      const index = step.done + i
      const active = i === 0
      const value = active ? current : pending(index)
      const suffix = value.load && unit(value.hand, current.hand)
      return <View key={index} ref={active ? activeRow : undefined} style={[table.row, !!suffix && { paddingBottom: 15 }]}>
        <View style={table.index}>
          <View style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center',
            backgroundColor: active ? colors.accent : 'transparent' }}>
            <Text style={[s.strong, !active && { color: colors.muted }]}>{value.warm ? 'W' : index + 1}</Text>
          </View>
        </View>
        {prior(value.warm ? -1 : recent.length + i)}
        <SetInputs row={value.warm ? 'Warm-up' : 'Set ' + (index + 1)} active={active} suffix={suffix} value={value} change={patch => change(index, patch)} />
      </View>
    })}
    {remaining > limit && <Action title="Show more sets" tone="outline" onPress={() => setLimit(limit + 20)} />}
    <SetOptions value={current} change={patch => change(step.done, patch)} />
  </View>
}
