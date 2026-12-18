import { Fragment, useEffect, useMemo, useState } from 'react'
import { Text, useWindowDimensions, View } from 'react-native'
import { ExerciseGroup } from '../ExerciseGroup'
import { id, nameOf, setText } from '../record'
import { Action, colors, Field, Icon, Mark, Page, Row, styles as s, Tap, useDesktop } from '../ui'
import { ExerciseField } from '../exercises/Search'
import { ExerciseLink } from '../exercises/Details'
import { Frame, Progress, Scale, sidebarPadding, type Controls } from './Frame'
import { clock, exerciseGroups, logSet, nextStep, numeric, prescription, previousSets, running, selectStep, setsFor, steps, swap, update, type SetEntry, type Step } from './model'
import { Superset } from './Superset'
import { draft, readSet, SetOptions, SetTable, type Draft, type SetRows } from './SetFields'

export type StrengthPage = 'list' | { swap: string } | 'add'

export default function Strength(controls: Controls & {
  page?: StrengthPage; open: (page: StrengthPage) => void; log: () => void
}) {
  const { activity, record, session, save, finish, edit } = controls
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
    return group.map(item => ({ step: item, previous: previousSets(record.sessions, item), recent: setsFor(session, item) }))
  }, [list, step, record.sessions, session])
  const openList = () => setPage('list')
  const logged = (session.exercises ?? []).flatMap((ex, exercise) => ex.sets.map((set, index) => ({ exercise, index, set })))
  const total = list.reduce((sum, ex) => sum + ex.sets, 0)
  const done = list.reduce((sum, ex) => sum + Math.min(ex.done, ex.sets), 0)

  function history(items: SetEntry[]) {
    return items.map(item => <Row key={item.set.id ?? item.exercise + '-' + item.index}
      title={session.exercises![item.exercise].name} detail={setText(item.set)} onPress={() => edit(item)} />)
  }

  if (typeof page === 'object') {
    const target = list.find(item => item.slot === page.swap)
    if (!target) return <Page title="Exercise changed" onBack={back}>
      <Text style={s.body}>Choose another exercise to swap.</Text>
    </Page>
    return <ChangeExercise controls={controls} step={target} back={back} done={log} />
  }
  if (page === 'add') return <ChangeExercise controls={controls} back={back} done={log} />
  const add = () => setPage('add')
  function select(item: Step) {
    save(selectStep(session, item))
    if (page === 'list') back()
  }
  const exercises = (desktop || page === 'list') && <>
    {!!list.length && <View>{exerciseGroups(list).map(group => {
      const first = group[0]
      if (group.length === 1) return <View key={first.slot}>
        {first === step && <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, width: 3,
          left: -(desktop ? sidebarPadding : s.page.paddingHorizontal), backgroundColor: colors.accent }} />}
        <Row selected={first === step} completed={first.done >= first.sets} title={first.name} trailing={first.done + '/' + first.sets}
          detail={prescription(first)} onPress={() => select(first)} />
      </View>
      return <ExerciseGroup key={first.slot} exercises={group} active={step} interactive>
        {(item, showRest) => {
          const complete = item.done >= item.sets
          return <Tap label={item.name + ', ' + item.done + ' of ' + item.sets + ' sets'} selected={item === step}
            style={{ ...s.spread, minHeight: 44, paddingVertical: 7, paddingRight: 30 }} onPress={() => select(item)}>
            <View style={s.grow}>
              <Text style={[s.strong, complete && item !== step && { color: colors.muted }]}>{item.name}</Text>
              <Text style={s.detail}>{prescription(item, showRest)}</Text>
            </View>
            {complete && <Icon name="check-circle" size={17} />}
            <Text style={s.label}>{item.done}/{item.sets}</Text>
          </Tap>
        }}
      </ExerciseGroup>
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
  const { current } = fields
  const grouped = rows.length > 1
  const openSwap = (item: Step) => setPage({ swap: item.slot })
  function submit(row: SetRows) {
    const values = readSet(row.current)
    if (!values || !running(session)) return
    const remaining = { ...drafts }
    delete remaining[row.draftKey]
    setDrafts(remaining)
    const source = row.step === step ? session : selectStep(session, row.step)
    save(logSet(source, list, row.step, { ...values, id: id() }))
  }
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
    {grouped && <SetOptions value={current} change={patch => fields.change(step.done, patch)} />}
    <Action title={grouped ? logLabel + ' · ' + step.name : logLabel} icon="check" disabled={!readSet(current)}
      onPress={() => submit(fields)} />
  </View>

  const progress = <Scale action={exerciseList} ratio={done / total} left={grouped ? undefined : label}
    right={done + '/' + total + ' sets'}>{marks}</Scale>
  if (grouped) return <Frame key={'superset:' + step.superset} controls={controls} sidebar={sidebar} action={action}>
    {progress}
    <Superset rows={rows} active={step} session={session} edit={edit} swap={openSwap} select={select} log={submit} />
  </Frame>

  return <Frame key={step.slot} controls={controls} sidebar={sidebar} action={action}>
    <View style={{ gap: desktop ? 9 : 4 }}>
      {progress}
      <View style={s.spread}>
        <ExerciseLink name={step.name} exerciseId={step.exerciseId}>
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

function ChangeExercise({ controls, step, back, done }: {
  controls: Controls; step?: Step; back: () => void; done: () => void
}) {
  const { session, save, activity } = controls
  const [name, setName] = useState('')
  const [exerciseId, setExerciseId] = useState<string>()
  const [sets, setSets] = useState('3')
  const [reps, setReps] = useState('10')
  const valid = name.trim() && (step ? name.trim() !== step.name : numeric(sets, true) > 0 && numeric(reps, true) > 0)
  const title = step ? 'Swap exercise' : 'Add exercise'
  function submit() {
    const exercise = { name: name.trim(), exerciseId, sets: numeric(sets, true), reps: numeric(reps, true) }
    if (step) save(swap(session, step, exercise.name, exerciseId))
    else {
      const next = update(session, {}, { added: [...session.nitkaLive?.added ?? [], exercise] })
      save(selectStep(next, steps(activity, next).at(-1)!))
    }
    done()
  }
  return <Page title={title} onBack={back} label={nameOf(activity)}
    footer={<Action title={title} icon={step ? 'repeat' : 'plus'} disabled={!valid} onPress={submit} />}>
    {step && <Text style={s.body}>Replace {step.name} for the remaining sets. Your plan and logged sets stay the same.</Text>}
    <ExerciseField replacing={step} value={name} onChange={(value, id) => { setName(value); setExerciseId(id) }} />
    {!step && <View style={s.row}>
      <View style={s.grow}><Field label="Sets" inputMode="numeric" value={sets} onChangeText={setSets} /></View>
      <View style={s.grow}><Field label="Reps" inputMode="numeric" value={reps} onChangeText={setReps} /></View>
    </View>}
  </Page>
}
