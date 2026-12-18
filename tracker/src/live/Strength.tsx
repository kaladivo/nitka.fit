import { Fragment, useEffect, useMemo, useState } from 'react'
import { Text, useWindowDimensions, View } from 'react-native'
import { id, nameOf, setText } from '../record'
import { Action, colors, Field, Icon, Mark, Page, Row, styles as s, Tap, useDesktop } from '../ui'
import { ExerciseField } from '../exercises/Search'
import { ExerciseLink } from '../exercises/Details'
import { Frame, Progress, Scale, sidebarPadding, type Controls } from './Frame'
import { clock, editSet, logSet, nextStep, numeric, prescription, previousSets, selectStep, setsFor, steps, swap, update, type SetEntry, type Step } from './model'
import { Superset } from './Superset'
import { draft, readSet, SetInputs, SetOptions, SetTable, type Draft } from './SetFields'

export type StrengthPage = 'list' | { swap: string } | 'add' | { exercise: number; index: number; id?: string }

export default function Strength(controls: Controls & {
  page?: StrengthPage; open: (page: StrengthPage) => void; log: () => void
}) {
  const { activity, record, session, save, finish } = controls
  const { page, open: setPage, back, log } = controls
  const desktop = useDesktop()
  const { width, height } = useWindowDimensions()
  const [drafts, setDrafts] = useState<Record<string, Partial<Draft>>>({})
  useEffect(() => {
    if (desktop && page === 'list') back()
  }, [desktop, page, back])
  const list = useMemo(() => steps(activity, session), [activity, session])
  const step = nextStep(list, session)
  const members = useMemo(() => {
    const group = step?.superset ? list.filter(item => item.superset === step.superset) : step ? [step] : []
    return group.map(item => ({ step: item, previous: previousSets(record.sessions, item.name), recent: setsFor(session, item.name) }))
  }, [list, step, record.sessions, session])
  const openList = () => setPage('list')
  const logged = (session.exercises ?? []).flatMap((ex, exercise) => ex.sets.map((set, index) => ({ exercise, index, set })))
  const total = list.reduce((sum, ex) => sum + ex.sets, 0)
  const done = list.reduce((sum, ex) => sum + Math.min(ex.done, ex.sets), 0)

  function edit(item: SetEntry) {
    setPage({ exercise: item.exercise, index: item.index, id: item.set.id })
  }

  function history(items: SetEntry[]) {
    return items.map(item => <Row key={item.set.id ?? item.exercise + '-' + item.index}
      title={session.exercises![item.exercise].name} detail={setText(item.set)} onPress={() => edit(item)} />)
  }

  if (typeof page === 'object' && 'swap' in page) {
    const target = list.find(item => item.slot === page.swap)
    if (!target) return <Page title="Exercise changed" onBack={back}>
      <Text style={s.body}>Choose another exercise to swap.</Text>
    </Page>
    return <ChangeExercise controls={controls} step={target} back={back} done={log} />
  }
  if (typeof page === 'object') {
    const set = session.exercises?.[page.exercise]?.sets[page.index]
    if (!set || set.id !== page.id) return <Page title="Set changed" onBack={back}>
      <Text style={s.body}>Open the updated log to edit this set.</Text>
    </Page>
    return <EditSet controls={controls} item={{ ...page, set }} back={back} done={log} />
  }
  if (page === 'add') return <ChangeExercise controls={controls} back={back} done={log} />
  const add = () => setPage('add')
  const exercises = (desktop || page === 'list') && <>
    {!!list.length && <View>{list.map((item, index) => {
      const current = item.slot === step?.slot
      return <Fragment key={item.slot}>
        {!!item.superset && item.superset !== list[index - 1]?.superset &&
          <Text style={[s.label, { marginTop: 12 }]}>Superset {item.superset}</Text>}
        <View>
          {current && <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, width: 3,
            left: -(desktop ? sidebarPadding : s.page.paddingHorizontal), backgroundColor: colors.accent }} />}
          <Row selected={current} completed={item.done >= item.sets} title={item.name} trailing={item.done + '/' + item.sets}
            detail={prescription(item, !item.superset)} onPress={() => { save(selectStep(session, item)); if (page === 'list') back() }} />
        </View>
      </Fragment>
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
  const marks = list.map(item => {
    const active = item === step
    const count = Math.min(item.sets, Math.floor(width))
    const filled = Math.floor(item.done * count / item.sets)
    return <Fragment key={item.slot}>
      <View style={{ width: active ? 3 : 2, flexShrink: 1, height: active ? '100%' : '80%',
        backgroundColor: active || item.done >= item.sets ? colors.accent : colors.muted }} />
      {Array.from({ length: count }, (_, i) => <View key={i} style={{ width: 2, flexShrink: 1, height: '45%',
        backgroundColor: i < filled ? colors.accent : colors.line }} />)}
    </Fragment>
  })
  if (!step) return <Frame controls={controls} sidebar={sidebar} action={list.length
    ? <Action title="Finish session" icon="check" onPress={finish} />
    : <Action title="Add exercise" icon="plus" onPress={add} />}>
    <View style={s.spread}>
      <Text accessibilityRole="header" style={[s.title, desktop && s.desktopTitle, s.grow]}>{list.length ? 'All sets logged' : nameOf(activity)}</Text>
      <Mark size={65} />
    </View>
    {desktop && !!list.length && <Scale left="Complete" right={done + '/' + total + ' sets'} ratio={1}>{marks}</Scale>}
    {!desktop && list.length ? <>
      <Row title="Exercises" detail={done + ' of ' + total + ' sets complete'} onPress={openList} />
      <Action title="Add exercise" icon="plus" tone="outline" onPress={add} />
    </> : !list.length && !logged.length && <Text style={s.body}>Add your first exercise to start logging sets.</Text>}
    {!desktop && !!logged.length && <View><Text style={s.label}>Logged sets · Tap to edit</Text>{history(logged)}</View>}
  </Frame>

  const rows = members.map(({ step, previous, recent }) => {
    const last = recent.at(-1)
    const target = Array.isArray(step.reps) ? step.reps[0] : step.reps
    const key = (index: number) => JSON.stringify([step.slot, step.name, index])
    const pending = (index: number) => {
      const reference = previous[recent.length + index - step.done] ?? last ?? previous.at(-1)
      const edits = drafts[key(index)]
      return { ...draft({ ...reference, reps: reference?.reps ?? target, rir: undefined }), ...edits, edits }
    }
    const current = pending(step.done)
    const change = (index: number, patch: Partial<Draft>) => {
      const row = key(index)
      if (index > step.done && patch.load) patch = { ...patch, hand: current.hand }
      setDrafts(all => ({ ...all, [row]: { ...all[row], ...patch } }))
    }
    return { step, previous, recent, pending, change, draftKey: key(step.done), current }
  })
  const fields = rows.find(row => row.step === step)!
  const { current, draftKey } = fields
  const grouped = rows.length > 1
  const openSwap = (item: Step) => setPage({ swap: item.slot })
  const values = readSet(current)
  const exerciseList = !desktop && <Tap label="Exercises" onPress={openList} style={{ ...s.row, gap: 6, minHeight: 44 }}>
    <Icon name="list" size={16} />
    <Text style={[s.strong, { fontSize: 15 }]}>Exercises</Text>
  </Tap>
  const { elapsed } = controls
  const end = session.nitkaLive?.restEnd ?? 0
  const rest = end - elapsed
  const restDuration = end - (session.nitkaLive?.restStart ?? elapsed)
  const compact = width < 360 || (!desktop && (width <= 430 || height <= 700) && step.name.length > 12)
  const label = current.warm ? 'Warm-up' : step.done >= step.sets ? 'Extra set' : 'Set ' + (step.done + 1) + ' of ' + step.sets
  const logLabel = current.warm ? 'Log warm-up' : 'Log set ' + (step.done + 1)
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
    <Action title={grouped ? logLabel + ' · ' + step.name : logLabel} icon="check" disabled={!values}
      onPress={() => {
        if (!values) return
        const remaining = { ...drafts }
        delete remaining[draftKey]
        setDrafts(remaining)
        save(logSet(session, list, step, { ...values, id: id() }))
      }} />
  </View>

  const progress = <Scale action={exerciseList} ratio={done / total} left={grouped ? desktop ? 'Superset ' + step.superset : undefined : label}
    right={done + '/' + total + ' sets'}>{marks}</Scale>
  if (grouped) return <Frame key={'superset:' + step.superset} controls={controls} sidebar={sidebar} action={action}>
    {progress}
    <Superset rows={rows} fields={fields} session={session} edit={edit} swap={openSwap}
      select={item => save(selectStep(session, item))} />
  </Frame>

  return <Frame key={step.slot} controls={controls} sidebar={sidebar} action={action}>
    <View style={{ gap: desktop ? 9 : 4 }}>
      {progress}
      <View style={s.spread}>
        <ExerciseLink name={step.name}>
          <Text accessibilityRole="header" style={[s.title, { flexShrink: 1 }, desktop && s.desktopTitle, compact && { fontSize: 32, lineHeight: 34 }]}>{step.name}</Text>
        </ExerciseLink>
        <Mark size={compact ? 42 : 60} />
      </View>
      <View style={s.spread}>
        <Text style={[s.strong, { flexShrink: 1 }, width < 365 && { fontSize: 14 }]}>{prescription(step)}</Text>
        <Tap label="Swap exercise" onPress={() => openSwap(step)} style={{ ...s.row, gap: desktop ? 7 : 5, minHeight: 44 }}>
          <Icon name="repeat" size={desktop ? 17 : 16} />
          <Text style={[s.strong, !desktop && { fontSize: 15 }]}>Swap</Text>
        </Tap>
      </View>
      {step.name !== step.planned && <Text style={s.detail}>In place of {step.planned}</Text>}
      {!!step.notes && <Text style={s.detail}>{step.notes}</Text>}
    </View>
    <SetTable {...fields} session={session} edit={edit} />
  </Frame>
}

function EditSet({ controls, item, back, done }: { controls: Controls; item: SetEntry; back: () => void; done: () => void }) {
  const { session, save } = controls
  const [value, setValue] = useState(() => draft(item.set))
  const change = (patch: Partial<Draft>) => setValue({ ...value, ...patch })
  const values = readSet(value)
  const [confirm, setConfirm] = useState(false)
  function submit(remove: boolean) {
    if (!remove && !values) return
    save(editSet(controls.activity, session, item, remove ? undefined : values))
    done()
  }
  return <Page title={session.exercises![item.exercise].name} label="Edit set" onBack={back}
    footer={<Action title="Save set" icon="check" onPress={() => submit(false)} disabled={!values} />}>
    <View style={s.row}><SetInputs value={value} change={change} /></View>
    <SetOptions value={value} change={change} />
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
    <ExerciseField replacing={step?.name} value={name} onChangeText={setName} />
    {!step && <View style={s.row}>
      <View style={s.grow}><Field label="Sets" inputMode="numeric" value={sets} onChangeText={setSets} /></View>
      <View style={s.grow}><Field label="Reps" inputMode="numeric" value={reps} onChangeText={setReps} /></View>
    </View>}
  </Page>
}
