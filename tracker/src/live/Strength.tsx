import { useEffect, useMemo, useState } from 'react'
import { Text, TextInput, useWindowDimensions, View } from 'react-native'
import type { LoggedSet } from '../../../shared/types'
import { id, nameOf, setText } from '../record'
import { Action, colors, Field, fonts, Icon, Mark, Page, Row, styles as s, Tap, useDesktop } from '../ui'
import { Frame, Progress, Scale, type Controls } from './Frame'
import { clock, editSet, logSet, nextStep, numeric, previousSets, selectStep, setsFor, steps, swap, update, type Step } from './model'

type Selection = { exercise: number; index: number; set: LoggedSet }

export type StrengthPage = 'list' | 'swap' | 'add' | { exercise: number; index: number; id?: string }

export default function Strength(controls: Controls & {
  page?: StrengthPage; open: (page: StrengthPage) => void; log: () => void
}) {
  const { activity, record, session, save, finish } = controls
  const { page, open: setPage, back, log } = controls
  const desktop = useDesktop()
  useEffect(() => {
    if (desktop && page === 'list') back()
  }, [desktop, page, back])
  const list = steps(activity, session)
  const step = nextStep(list, session)
  const name = step?.name
  const previous = useMemo(() => name ? previousSets(record.sessions, name) : [], [record.sessions, name])
  const openList = () => setPage('list')
  const logged = (session.exercises ?? []).flatMap((ex, exercise) => ex.sets.map((set, index) => ({ exercise, index, set })))
  const total = list.reduce((sum, ex) => sum + ex.sets, 0)
  const done = list.reduce((sum, ex) => sum + Math.min(ex.done, ex.sets), 0)

  function history(items: Selection[]) {
    return items.map(item => <Row key={item.set.id ?? item.exercise + '-' + item.index}
      title={session.exercises![item.exercise].name} detail={setText(item.set)} onPress={() => setPage({ exercise: item.exercise, index: item.index, id: item.set.id })} />)
  }

  if (typeof page === 'object') {
    const set = session.exercises?.[page.exercise]?.sets[page.index]
    if (!set || set.id !== page.id) return <Page title="Set changed" onBack={back}>
      <Text style={s.body}>Open the updated log to edit this set.</Text>
    </Page>
    return <EditSet controls={controls} item={{ ...page, set }} back={back} done={log} />
  }
  if (page === 'swap' || page === 'add') return <ChangeExercise controls={controls} step={page === 'swap' ? step : undefined} back={back} done={log} />
  const add = () => setPage('add')
  const exercises = (desktop || page === 'list') && <>
    {!!list.length && <View>{list.map(item => {
      const current = desktop && item.slot === step?.slot
      return <View key={item.slot} style={current && { borderLeftWidth: 3, borderLeftColor: colors.accent, paddingLeft: 12 }}>
        <Row selected={current} title={item.name} trailing={item.done + '/' + item.sets}
          detail={prescription(item)} onPress={() => { save(selectStep(session, item)); if (page === 'list') back() }} />
      </View>
    })}</View>}
    {(!!list.length || !desktop) && <Action title="Add exercise" tone="outline" icon="plus" onPress={add} />}
    {!!activity.notes && <Text style={s.body}>{activity.notes}</Text>}
    {!!logged.length && <View>
      <Text style={s.label}>Logged sets · {desktop ? 'Select' : 'Tap'} to edit</Text>
      {history(desktop ? logged.slice().reverse() : logged)}
    </View>}
  </>
  if (page === 'list' && !desktop) return <Page title="Exercises" label={nameOf(activity)} onBack={back}>
    {exercises}
  </Page>
  const sidebar = desktop && !!(list.length || logged.length || activity.notes) && <>
    <Text style={s.heading}>{nameOf(activity)}</Text>
    {exercises}
  </>
  if (!step) return <Frame controls={controls} sidebar={sidebar} action={list.length
    ? <Action title="Finish session" icon="check" onPress={finish} />
    : <Action title="Add exercise" icon="plus" onPress={add} />}>
    <View style={s.spread}>
      <Text accessibilityRole="header" style={[s.title, desktop && s.desktopTitle, s.grow]}>{list.length ? 'All sets logged' : nameOf(activity)}</Text>
      <Mark size={65} />
    </View>
    {desktop && !!list.length && <Scale left="Complete" right={done + '/' + total + ' sets'} ratio={1} />}
    {!desktop && list.length ? <>
      <Row title="Exercises" detail={done + ' of ' + total + ' sets complete'} onPress={openList} />
      <Action title="Add exercise" icon="plus" tone="outline" onPress={add} />
    </> : !list.length && !logged.length && <Text style={s.body}>Add your first exercise to start logging sets.</Text>}
    {!desktop && !!logged.length && <View><Text style={s.label}>Logged sets · Tap to edit</Text>{history(logged)}</View>}
  </Frame>

  const recent = setsFor(session, step.name)
  const prior = previous[recent.length] ?? previous.at(-1)
  const reference = recent.at(-1) ?? prior
  const swapAction = <Tap label="Swap exercise" onPress={() => setPage('swap')} style={{ ...s.row, gap: 7, minHeight: 44 }}>
    <Icon name="repeat" size={17} /><Text style={s.strong}>Swap</Text>
  </Tap>
  return <Entry key={JSON.stringify([step.slot, step.name, logged.length])}
    controls={controls} sidebar={sidebar} swapAction={swapAction} step={step} done={done} total={total} prior={prior} reference={reference}
    onSubmit={set => save(logSet(session, list, step, set))}>
    {!desktop && <View style={s.spread}>
      <Tap label="Exercises" onPress={openList} style={{ ...s.row, gap: 7, minHeight: 44 }}>
        <Icon name="list" size={18} />
        <Text style={s.strong}>Exercises</Text>
      </Tap>
      {swapAction}
    </View>}
    {!desktop && !!logged.length && <View><Text style={s.label}>Last set · Tap to edit</Text>{history(logged.slice(-1))}</View>}
  </Entry>
}

function prescription(step: Step) {
  return [
    (Array.isArray(step.reps) ? step.reps.join('–') : step.reps) + ' reps',
    step.rir != null && step.rir + ' RIR',
    step.restSec === 0 ? 'No rest' : clock(step.restSec ?? 90) + ' rest',
  ].filter(Boolean).join(' · ')
}

function Entry({ controls, step, done, total, prior, reference, onSubmit, sidebar, swapAction, children }: {
  controls: Controls; step: Step; done: number; total: number; prior?: LoggedSet; reference?: LoggedSet
  onSubmit: (set: LoggedSet) => void; sidebar: React.ReactNode; swapAction: React.ReactNode; children: React.ReactNode
}) {
  const { session, save, elapsed } = controls
  const form = useSetForm({
    ...reference, reps: reference?.reps ?? (Array.isArray(step.reps) ? step.reps[0] : step.reps),
    rir: undefined,
  })
  const end = session.nitkaLive?.restEnd ?? 0
  const rest = end - elapsed
  const restDuration = end - (session.nitkaLive?.restStart ?? elapsed)
  const { width, height } = useWindowDimensions()
  const desktop = useDesktop()
  const compact = !desktop && (width <= 430 || height <= 700) && step.name.length > 12
  const label = form.values.isWarmup ? 'Warm-up' : step.done >= step.sets ? 'Extra set' : 'Set ' + (step.done + 1) + ' of ' + step.sets
  const changeRest = (restEnd: number) => save(update(session, {}, { restEnd }))
  const action = <View style={{ gap: 8 }}>
    {rest > 0 && <View>
      <Progress ratio={rest / restDuration} />
      <View style={s.spread}>
        <View style={s.row}>
          <Text style={s.label}>Rest</Text>
          <Text style={[s.heading, { fontSize: 38, lineHeight: 44, fontVariant: ['tabular-nums'] }]}>{clock(rest)}</Text>
        </View>
        <View style={s.row}>
          <Tap label="Add 15 seconds" style={s.touch} onPress={() => changeRest(end + 15)}><Text style={s.strong}>+15 s</Text></Tap>
          <Tap label="Skip rest" style={s.touch} onPress={() => changeRest(0)}><Text style={s.strong}>Skip</Text></Tap>
        </View>
      </View>
    </View>}
    <Action title={form.values.isWarmup ? 'Log warm-up' : 'Log set'} icon="check" disabled={!form.valid}
      onPress={() => onSubmit({ ...form.values, id: id() })} />
  </View>

  return <Frame controls={controls} sidebar={sidebar} action={action}>
    <View style={{ gap: 9 }}>
      <Scale compact={!desktop} ratio={done / total} left={step.superset ? 'Superset ' + step.superset + '  /  ' + label : label}
        right={done + '/' + total + ' sets'} />
      <View style={s.spread}>
        <Text accessibilityRole="header" style={[s.title, s.grow, desktop && s.desktopTitle, compact && { fontSize: 32, lineHeight: 34 }]}>{step.name}</Text>
        <Mark size={compact ? 42 : 60} />
      </View>
      <View style={s.spread}>
        <Text style={[s.strong, {flexShrink: 1}]}>{prescription(step)}</Text>
        {desktop && swapAction}
      </View>
      {step.name !== step.planned && <Text style={s.detail}>In place of {step.planned}</Text>}
      {!!step.notes && <Text style={s.detail}>{step.notes}</Text>}
    </View>
    <View style={{ gap: 10 }}>
      {!!prior && <Text style={s.detail}>Previous · {setText(prior)}</Text>}
      {form.fields}
    </View>
    {children}
  </Frame>
}

function useSetForm(initial: LoggedSet) {
  const desktop = useDesktop()
  const [load, setLoad] = useState(String(initial.kgPerHand ?? initial.kg ?? ''))
  const [reps, setReps] = useState(String(initial.reps))
  const [rir, setRir] = useState(String(initial.rir ?? ''))
  const [warm, setWarm] = useState(!!initial.isWarmup)
  const [hand, setHand] = useState(initial.kgPerHand != null)
  const values: LoggedSet = { reps: numeric(reps, true) }
  if (load) values[hand ? 'kgPerHand' : 'kg'] = numeric(load)
  if (rir) values.rir = numeric(rir, true)
  if (warm) values.isWarmup = true
  const valid = !Object.values(values).some(Number.isNaN)

  function field(label: string, value: string, set: (value: string) => void, decimal = false) {
    return <View style={[s.grow, { gap: 7 }]}>
      <Text style={s.label}>{label}</Text>
      <TextInput accessibilityLabel={label} inputMode={decimal ? 'decimal' : 'numeric'}
        value={value} onChangeText={set} placeholder="–" placeholderTextColor={colors.muted} selectTextOnFocus
        style={[s.field, { fontFamily: fonts.display, fontWeight: '600', fontSize: 33, lineHeight: 40,
          textAlign: 'center', paddingHorizontal: 3, borderColor: value && Number.isNaN(numeric(value, !decimal)) ? colors.warning : colors.line }]} />
    </View>
  }
  function toggle(label: string, selected: boolean, set: (value: boolean) => void) {
    return <Tap label={label} selected={selected} style={{ ...s.row, minHeight: 44, gap: 7 }} onPress={() => set(!selected)}>
      <Icon name={selected ? 'check-square' : 'square'} size={18} color={selected ? colors.ink : colors.muted} />
      <Text style={s.body}>{label}</Text>
    </Tap>
  }
  const fields = <View style={{ gap: 6 }}>
    <View style={s.row}>{field(hand ? 'kg/hand' : 'kg', load, setLoad, true)}{field('Reps', reps, setReps)}{field('RIR', rir, setRir)}</View>
    <View style={[s.spread, s.rule, { paddingBottom: 6 }, desktop && { justifyContent: 'flex-start', gap: 30 }]}>
      {toggle('Per hand', hand, setHand)}{toggle('Warm-up', warm, setWarm)}
    </View>
    {!valid && <Text style={s.hint}>Use a nonnegative weight and whole numbers for reps and RIR.</Text>}
  </View>
  return { fields, values, valid }
}

function EditSet({ controls, item, back, done }: { controls: Controls; item: Selection; back: () => void; done: () => void }) {
  const { session, save } = controls
  const form = useSetForm(item.set)
  const [confirm, setConfirm] = useState(false)
  function submit(remove: boolean) {
    save(editSet(controls.activity, session, item, remove ? undefined : form.values))
    done()
  }
  return <Page title={session.exercises![item.exercise].name} label="Edit set" onBack={back}
    footer={<Action title="Save set" icon="check" onPress={() => submit(false)} disabled={!form.valid} />}>
    {form.fields}
    <Action title={confirm ? 'Confirm removal' : 'Remove set'} icon="trash-2" tone="outline"
      onPress={() => confirm ? submit(true) : setConfirm(true)} />
  </Page>
}

function ChangeExercise({ controls, step, back, done }: {
  controls: Controls; step?: Step; back: () => void; done: () => void
}) {
  const { session, save, activity } = controls
  const [name, setName] = useState('')
  const [sets, setSets] = useState('3')
  const [reps, setReps] = useState('10')
  const valid = name.trim() && (step ? name.trim() !== step.name : numeric(sets, true) > 0 && numeric(reps, true) > 0)
  const title = step ? 'Swap exercise' : 'Add exercise'
  function submit() {
    const exercise = { name: name.trim(), sets: numeric(sets, true), reps: numeric(reps, true) }
    if (step) save(swap(session, step, exercise.name))
    else {
      const next = update(session, {}, { added: [...session.nitkaLive?.added ?? [], exercise] })
      save(selectStep(next, steps(activity, next).at(-1)!))
    }
    done()
  }
  return <Page title={title} onBack={back} label={nameOf(activity)}
    footer={<Action title={title} icon={step ? 'repeat' : 'plus'} disabled={!valid} onPress={submit} />}>
    {step && <Text style={s.body}>Replace {step.name} for the remaining sets. Your plan and logged sets stay the same.</Text>}
    <Field label="Exercise name" value={name} onChangeText={setName} placeholder="Dumbbell press" />
    {!step && <View style={s.row}>
      <View style={s.grow}><Field label="Sets" inputMode="numeric" value={sets} onChangeText={setSets} /></View>
      <View style={s.grow}><Field label="Reps" inputMode="numeric" value={reps} onChangeText={setReps} /></View>
    </View>}
  </Page>
}
