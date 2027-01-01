import { useState } from 'react'
import { Text, View } from 'react-native'
import type { Activity, Exercise } from '../../shared/types'
import { resolveExercise } from '../../shared/exercises'
import { Action, colors, Field, Icon, Page, Segments, styles, Tap, useDesktop, type IconName } from './ui'
import { dateText, id, nameOf, ymd } from './record'
import { ExerciseField } from './exercises/Search'
import { linkedToNext, moveAt, removeAt, toggleLink } from './supersets'
import Calendar from './Calendar'
import DateField from './DateField'

const kinds = [
  ['strength', 'Strength', 'layers'],
  ['running', 'Running', 'activity'],
  ['meditation', 'Meditation', 'sun'],
  ['other', 'Other', 'plus'],
] as const
export function activityIcon(activity: string): IconName {
  return kinds.find(([type]) => type === activity)?.[2] ?? 'circle'
}

type Draft = ReturnType<typeof draft>
function draft(exercise?: Exercise) {
  const timed = !!exercise?.durationSeconds
  return {
    key: id(), original: exercise, name: exercise?.name ?? '', exerciseId: exercise?.exerciseId,
    sets: String(exercise?.sets ?? 3),
    timed, seconds: String(exercise?.durationSeconds ?? 30),
    reps: Array.isArray(exercise?.reps) ? exercise.reps.join('-') : String(timed ? 10 : exercise?.reps ?? 10),
    load: String(exercise?.kgPerHand ?? exercise?.kg ?? ''), perHand: exercise?.kgPerHand !== undefined,
    warmups: String(exercise?.warmupSets ?? ''),
    rest: String(exercise ? exercise.restSec ?? '' : 90),
    rir: String(exercise?.rir ?? ''), superset: exercise?.superset ?? '', notes: exercise?.notes ?? '',
  }
}
function number(text: string, label: string, whole = false, min = 0) {
  const value = Number(text.replace(',', '.'))
  if (!text.trim() || !Number.isFinite(value) || value < min || (whole && !Number.isSafeInteger(value))) {
    throw new Error('Check ' + label + '. Enter ' + (whole ? 'a whole number' : 'a number') + ' of ' + min + ' or more.')
  }
  return value
}
function amount(d: Draft): Pick<Exercise, 'reps' | 'durationSeconds'> {
  if (d.timed) return { reps: 1, durationSeconds: number(d.seconds, 'time', true, 1) }
  const [low, high, extra] = d.reps.split(/[-–]/)
  const min = number(low, 'reps', true, 1)
  if (extra !== undefined) throw new Error('Use a count or range for reps, like 8 or 8-12.')
  return { reps: high === undefined ? min : [min, number(high, 'upper rep limit', true, min)], durationSeconds: undefined }
}
function exercise(d: Draft, index: number): Exercise {
  if (!d.name.trim()) throw new Error('Give exercise ' + (index + 1) + ' a name.')
  const load = d.load.trim() ? number(d.load, 'weight') : undefined
  return {
    ...d.original, name: d.name.trim(), exerciseId: d.exerciseId, sets: number(d.sets, 'sets', true, 1),
    ...amount(d), kg: d.perHand ? undefined : load, kgPerHand: d.perHand ? load : undefined,
    warmupSets: d.warmups.trim() ? number(d.warmups, 'warm-up sets', true) : undefined,
    restSec: d.rest.trim() ? number(d.rest, 'rest time', true) : undefined,
    rir: d.rir.trim() ? number(d.rir, 'reps left', true) : undefined,
    superset: d.superset || undefined, notes: d.notes.trim() || undefined,
  }
}

function ExerciseForm({ item, index, count, change, move, remove }: {
  item: Draft; index: number; count: number; change: (item: Draft) => void; move: (by: -1 | 1) => void; remove: () => void
}) {
  const desktop = useDesktop()
  const [advanced, setAdvanced] = useState(Boolean(item.load || item.warmups || item.rir || item.notes))
  function input(key: keyof Omit<Draft, 'original' | 'key' | 'timed' | 'perHand'>) {
    return { value: item[key], onChangeText: (value: string) => change({ ...item, [key]: value }) }
  }
  function rename(name: string, exerciseId?: string) {
    const movement = resolveExercise(name, exerciseId)
    change({ ...item, name, exerciseId, timed: movement ? !!movement.timed : item.timed })
  }
  const trash = <Tap label={'Remove exercise ' + (index + 1)} style={{ ...styles.touch, height: 49, marginTop: 24 }} onPress={remove}>
    <Icon name="trash-2" size={18} color={colors.muted} />
  </Tap>
  return <View style={{ gap: 10 }}>
    <View style={desktop ? [styles.row, { alignItems: 'flex-start' }] : { gap: 10 }}>
      <View style={[styles.row, { alignItems: 'flex-start', gap: 6 }, desktop && styles.grow]}>
        <View style={styles.grow}>
          <ExerciseField label={'Exercise ' + (index + 1)} value={item.name} onChange={rename} />
        </View>
        {!desktop && trash}
      </View>
      <View style={[styles.row, desktop && { width: 252 }]}>
        <View style={styles.grow}><Field label="Sets" inputMode="numeric" {...input('sets')} /></View>
        <View style={styles.grow}>{item.timed
          ? <Field label="Time (s)" inputMode="numeric" {...input('seconds')} />
          : <Field label="Reps" placeholder="8-12" {...input('reps')} />}</View>
        <View style={styles.grow}><Field label="Rest (s)" inputMode="numeric" {...input('rest')} /></View>
      </View>
      {desktop && trash}
    </View>
    <View style={[styles.row, { gap: 0 }]}>
      <Tap expanded={advanced} style={{ ...styles.row, ...styles.grow, minHeight: 44, gap: 7 }} onPress={() => setAdvanced(!advanced)}>
        <Icon name={advanced ? 'minus' : 'plus'} size={16} />
        <Text style={[styles.detail, { flexShrink: 1 }]}>Time, weight, warm-ups and more</Text>
      </Tap>
      {count > 1 && ([[-1, 'up'], [1, 'down']] as const).map(([by, direction]) => <Tap key={direction}
        label={'Move exercise ' + (index + 1) + ' ' + direction} disabled={index + by < 0 || index + by === count}
        style={{ ...styles.touch, width: 44 }} onPress={() => move(by)}>
        <Icon name={by < 0 ? 'arrow-up' : 'arrow-down'} size={18} color={colors.muted} />
      </Tap>)}
    </View>
    {advanced && <>
      <Segments options={[['reps', 'Reps'], ['time', 'Time']]} value={item.timed ? 'time' : 'reps'}
        change={value => change({ ...item, timed: value === 'time' })} />
      <View style={[styles.row, { alignItems: 'flex-end' }]}>
        <View style={styles.grow}><Field label="Weight (kg)" inputMode="decimal" placeholder="Optional" {...input('load')} /></View>
        <Tap label="Weight per hand" selected={item.perHand} style={{ ...styles.row, ...styles.grow, minHeight: 49, gap: 7 }}
          onPress={() => change({ ...item, perHand: !item.perHand })}>
          <Icon name={item.perHand ? 'check-square' : 'square'} size={17} /><Text style={styles.body}>Per hand</Text>
        </Tap>
      </View>
      <View style={styles.row}>
        <View style={styles.grow}><Field label="Warm-up sets" inputMode="numeric" placeholder="0" {...input('warmups')} /></View>
        <View style={styles.grow}><Field label="Reps left (RIR)" inputMode="numeric" {...input('rir')} /></View>
      </View>
      <Field label="Exercise cues" placeholder="Pause at the chest" {...input('notes')} />
    </>}
  </View>
}

export default function Planner({ date, initial, type, choose, onBack, onSave }: {
  date: string; initial?: Activity; type?: string; choose: (type: string) => void; onBack: () => void
  onSave: (item: Activity, count: number, interval: number) => void
}) {
  const desktop = useDesktop()
  const kind = initial?.activity ?? type
  const [custom, setCustom] = useState('')
  const [title, setTitle] = useState(initial?.title ?? '')
  const [when, setWhen] = useState(date)
  const [minutes, setMinutes] = useState(String(initial?.targetMinutes ?? (type === 'meditation' ? '20' : '')))
  const [km, setKm] = useState(String(initial?.targetKm ?? (type === 'running' ? '5' : '')))
  const [notes, setNotes] = useState(initial?.notes ?? '')
  const [exercises, setExercises] = useState(() => initial?.exercises?.map(draft) ?? (initial ? [] : [draft()]))
  const [repeat, setRepeat] = useState(0)
  const [count, setCount] = useState('7')
  const [error, setError] = useState('')
  const strength = kind === 'strength' || !!initial?.exercises
  const distance = (kind !== 'strength' && kind !== 'meditation') || initial?.targetKm !== undefined
  const validDate = /^\d{4}-\d\d-\d\d$/.test(when) && ymd(new Date(when + 'T12:00:00')) === when
  function save() {
    try {
      if (!validDate) throw new Error('Choose a valid date.')
      const activity = kind === 'other' && !initial ? custom.trim() : kind
      if (!activity) throw new Error('Enter an activity type.')
      const total = repeat ? number(count, 'occurrences', true, 2) : 1
      if (total > 366) throw new Error('Choose up to 366 occurrences.')
      const item: Activity = {
        ...initial, activity, date: when, id: initial?.id ?? id(), title: title.trim() || undefined,
        targetMinutes: minutes.trim() ? number(minutes, 'minutes', false, 0.01) : undefined,
        targetKm: km.trim() && distance ? number(km, 'distance', false, 0.001) : undefined,
        exercises: strength ? exercises.map(exercise) : undefined,
        notes: notes.trim() || undefined,
      }
      onSave(item, total, repeat)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Check the activity details.')
    }
  }

  if (!kind) return <Page title="Add activity" label={desktop ? dateText(validDate ? when : date) : 'Plan'} onBack={onBack} desktopWidth={1060}>
    <View style={desktop && styles.columns}>
      <View style={desktop && styles.grow}>{kinds.map(([key, title, icon]) =>
        <Tap key={key} label={title} onPress={() => {
          if (!validDate) setWhen(date)
          setError('')
          choose(key)
          setMinutes(key === 'meditation' ? '20' : '')
          setKm(key === 'running' ? '5' : '')
        }} style={{ ...styles.row, ...styles.rule, minHeight: 82, gap: 17 }}>
          <Icon name={icon} size={24} />
          <Text style={[styles.heading, styles.grow]}>{title}</Text>
          <Icon name="chevron-right" size={18} color={colors.muted} />
        </Tap>)}</View>
      {desktop && <View style={styles.aside}><Calendar date={validDate ? when : date} select={setWhen} entries={[]} /></View>}
    </View>
  </Page>
  const basics = <>
    {kind === 'other' && !initial && <Field label="Activity type" value={custom} onChangeText={setCustom} placeholder="Cycling, yoga, swimming…" />}
    <View style={[styles.row, { flexWrap: 'wrap' }]}>
      <View style={{ flexBasis: 140, flexGrow: 1 }}>
        <Field label="Title (optional)" value={title} onChangeText={setTitle}
          placeholder={kind === 'strength' ? 'Upper body' : kind === 'running' ? 'Easy run' : 'Evening session'} />
      </View>
      <View style={{ flexBasis: 170, flexGrow: 1 }}>
        <DateField value={when} onChange={setWhen} />
      </View>
    </View>
  </>
  const movements = strength && <>
    <View>{exercises.map((item, index) => {
      const follows = linkedToNext(exercises, index - 1)
      const linked = linkedToNext(exercises, index)
      return <View key={item.key} style={!follows && { paddingTop: 14, borderTopColor: colors.line, borderTopWidth: 1 }}>
        {!!item.superset && !follows && <Text style={[styles.label, { marginBottom: 10 }]}>Superset {item.superset}</Text>}
        <ExerciseForm item={item} index={index} count={exercises.length}
          change={next => setExercises(exercises.map(x => x === item ? next : x))}
          move={by => setExercises(moveAt(exercises, index, by))}
          remove={() => setExercises(removeAt(exercises, index))} />
        {index < exercises.length - 1 && <Tap label={'Superset with next, exercises ' + (index + 1) + ' and ' + (index + 2)}
          selected={linked} style={{ ...styles.row, minHeight: 44, gap: 7 }} onPress={() => setExercises(toggleLink(exercises, index))}>
          <Icon name={linked ? 'check-square' : 'square'} size={17} /><Text style={styles.detail}>Superset with next</Text>
        </Tap>}
      </View>
    })}</View>
    <Action title="Add exercise" icon="plus" tone="outline" onPress={() => setExercises([...exercises, draft()])} />
  </>
  const targets = <View style={styles.row}>
    {distance && <View style={styles.grow}><Field label="Distance (km)" inputMode="decimal" value={km} onChangeText={setKm} placeholder="Optional" /></View>}
    <View style={styles.grow}><Field label="Time (min)" inputMode="decimal" value={minutes} onChangeText={setMinutes} placeholder="Optional" /></View>
  </View>
  const repetition = !initial && <View style={{gap: 10}}>
    <Text style={styles.label}>Repeat</Text>
    <View style={styles.row}>{([0, 1, 7]).map((n, i) => <Tap key={n} onPress={() => setRepeat(n)}
      selected={repeat === n} style={{ ...styles.grow, ...styles.touch, borderWidth: 1, borderColor: colors.line,
        borderRadius: 9, backgroundColor: repeat === n ? colors.ink : 'transparent' }}>
      <Text style={[styles.detail, { color: repeat === n ? colors.bg : colors.ink }]}>{['Once', 'Daily', 'Weekly'][i]}</Text>
    </Tap>)}</View>
    {!!repeat && <Field label="Occurrences including this one" value={count} inputMode="numeric" onChangeText={setCount} />}
  </View>
  const memo = <Field label="Notes" value={notes} onChangeText={setNotes} placeholder="Anything to remember?" multiline />
  return <Page title={initial ? 'Edit activity' : kind} label={initial ? nameOf(initial) : 'New activity'}
    desktopWidth={1160} onBack={onBack}
    footer={<>{!!error && <Text accessibilityRole="alert" style={styles.hint}>{error}</Text>}
      <Action title={initial ? 'Save changes' : 'Add to plan'} onPress={save} icon="check" /></>}>
    {desktop ? <View style={styles.columns}>
      <View style={[strength ? styles.aside : styles.grow, { gap: 20 }]}>
        {basics}
        {strength && targets}
        {repetition}
        {strength && memo}
      </View>
      <View style={[styles.grow, { gap: 20 }]}>
        {strength ? movements : <>{targets}{memo}</>}
      </View>
    </View> : <>{basics}{movements}{targets}{repetition}{memo}</>}
  </Page>
}
