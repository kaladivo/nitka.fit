import { useState } from 'react'
import { Text, View } from 'react-native'
import type { Activity, Exercise } from '../../shared/types'
import { Action, colors, Field, Icon, Page, styles, Tap, useDesktop, type IconName } from './ui'
import { dateText, id, nameOf, ymd } from './record'
import { ExerciseField } from './exercises/Search'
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
  return {
    key: id(), original: exercise, name: exercise?.name ?? '', exerciseId: exercise?.exerciseId,
    sets: String(exercise?.sets ?? 3),
    reps: Array.isArray(exercise?.reps) ? exercise.reps.join('-') : String(exercise?.reps ?? 10),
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
function exercise(d: Draft, index: number): Exercise {
  if (!d.name.trim()) throw new Error('Give exercise ' + (index + 1) + ' a name.')
  const [low, high, extra] = d.reps.split(/[-–]/)
  const min = number(low, 'reps', true, 1)
  if (extra !== undefined) throw new Error('Use a count or range for reps, like 8 or 8-12.')
  return {
    ...d.original, name: d.name.trim(), exerciseId: d.exerciseId, sets: number(d.sets, 'sets', true, 1),
    reps: high === undefined ? min : [min, number(high, 'upper rep limit', true, min)],
    restSec: d.rest.trim() ? number(d.rest, 'rest time', true) : undefined,
    rir: d.rir.trim() ? number(d.rir, 'reps in reserve', true) : undefined,
    superset: d.superset.trim() || undefined, notes: d.notes.trim() || undefined,
  }
}

function ExerciseForm({ item, index, change, remove }: {
  item: Draft; index: number; change: (item: Draft) => void; remove: () => void
}) {
  const desktop = useDesktop()
  const [advanced, setAdvanced] = useState(Boolean(item.superset || item.rir || item.notes))
  function input(key: keyof Omit<Draft, 'original' | 'key'>) {
    return { value: item[key], onChangeText: (value: string) => change({ ...item, [key]: value }) }
  }
  const trash = <Tap label={'Remove exercise ' + (index + 1)} style={{ ...styles.touch, height: 49, marginTop: 24 }} onPress={remove}>
    <Icon name="trash-2" size={18} color={colors.muted} />
  </Tap>
  return <View style={{ gap: 10, paddingTop: 14, borderTopColor: colors.line, borderTopWidth: 1 }}>
    <View style={desktop ? [styles.row, { alignItems: 'flex-start' }] : { gap: 10 }}>
      <View style={[styles.row, { alignItems: 'flex-start', gap: 6 }, desktop && styles.grow]}>
        <View style={styles.grow}>
          <ExerciseField label={'Exercise ' + (index + 1)} value={item.name}
            onChange={(name, exerciseId) => change({ ...item, name, exerciseId })} />
        </View>
        {!desktop && trash}
      </View>
      <View style={[styles.row, desktop && { width: 252 }]}>
        <View style={styles.grow}><Field label="Sets" inputMode="numeric" {...input('sets')} /></View>
        <View style={styles.grow}><Field label="Reps" placeholder="8-12" {...input('reps')} /></View>
        <View style={styles.grow}><Field label="Rest (s)" inputMode="numeric" {...input('rest')} /></View>
      </View>
      {desktop && trash}
    </View>
    <Tap style={{ ...styles.row, minHeight: 44, gap: 7 }} onPress={() => setAdvanced(!advanced)}>
      <Icon name={advanced ? 'minus' : 'plus'} size={16} /><Text style={styles.detail}>Superset, RIR and cues</Text>
    </Tap>
    {advanced && <>
      <View style={styles.row}>
        <View style={styles.grow}><Field label="Superset" placeholder="A" {...input('superset')} /></View>
        <View style={styles.grow}><Field label="Reps in reserve" inputMode="numeric" {...input('rir')} /></View>
      </View>
      <Text style={styles.detail}>Use the same letter on exercises you want to alternate.</Text>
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
    {exercises.map((item, index) => <ExerciseForm key={item.key} item={item} index={index}
      change={next => setExercises(exercises.map(x => x === item ? next : x))}
      remove={() => setExercises(exercises.filter(x => x !== item))} />)}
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
