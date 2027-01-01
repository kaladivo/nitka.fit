import { useState } from 'react'
import { Text, View } from 'react-native'
import { resolveExercise } from '../../../shared/exercises'
import { trackByTime } from '../../../shared/workout'
import { ExerciseField } from '../exercises/Search'
import { nameOf } from '../record'
import { Action, Field as TextField, Icon, Page, Row, Segments, styles as s, Tap } from '../ui'
import type { Controls } from './Frame'
import { changeExercise, linkSuperset, numeric, selectStep, steps, swap, update, type Step } from './model'

export function Pair({ step, list, back, add, done }: {
  step: Step; list: Step[]; back: () => void; add: () => void; done: (partners: Step[]) => void
}) {
  const [chosen, choose] = useState<string[]>([])
  const options = list.filter(item => item !== step && item.pending.length && (!step.superset || item.superset !== step.superset))
  const partners = options.filter(item => chosen.includes(item.slot))
  const toggle = (item: Step) => {
    const group = options.filter(other => other === item || item.superset && other.superset === item.superset).map(other => other.slot)
    choose(chosen.includes(item.slot) ? chosen.filter(slot => !group.includes(slot)) : [...chosen, ...group])
  }
  return <Page title={'Superset ' + step.name} onBack={back} label="Alternate sets" footer={<Action title="Save superset" icon="link"
    disabled={!partners.length} onPress={() => done(partners)} />}>
    <Text style={s.body}>Choose what to alternate with. Rest starts after each round.</Text>
    <View>{options.map(item => {
      const selected = chosen.includes(item.slot)
      return <Tap key={item.slot} label={item.name} selected={selected} style={{ ...s.row, ...s.rule, minHeight: 60 }}
        onPress={() => toggle(item)}>
        <Icon name={selected ? 'check-square' : 'square'} />
        <View style={s.grow}><Text style={s.strong}>{item.name}</Text><Text style={s.detail}>{item.sets - item.done} {item.sets - item.done === 1 ? 'set' : 'sets'} left</Text></View>
      </Tap>
    })}</View>
    <Row title="Add another exercise" icon="plus" onPress={add} />
  </Page>
}

export function Note({ step, text, back, done }: { step: Step; text: string; back: () => void; done: (text: string) => void }) {
  const [note, setNote] = useState(text)
  return <Page title="Exercise note" onBack={back} label={step.name} footer={<Action title="Save note" icon="check" onPress={() => done(note)} />}>
    <TextField label="Note" value={note} onChangeText={setNote} multiline autoFocus placeholder="Seat at 4, elbows in" />
  </Page>
}

export function ChangeExercise({ controls, step, partner, back, done }: {
  controls: Controls; step?: Step; partner?: Step; back: () => void; done: () => void
}) {
  const { session, save, activity } = controls
  const [name, setName] = useState('')
  const [exerciseId, setExerciseId] = useState<string>()
  const [sets, setSets] = useState(String(partner ? partner.sets - partner.done || 3 : 3))
  const [reps, setReps] = useState('10')
  const [time, setTime] = useState('30')
  const [timed, setTimed] = useState(!!step?.durationSeconds)
  const target = timed ? time : reps
  const valid = name.trim() && (step ? name.trim() !== step.name : numeric(sets, true) > 0 && numeric(target, true) > 0)
  const title = step ? 'Swap exercise' : 'Add exercise'
  function change(value: string, id?: string) {
    setName(value)
    setExerciseId(id)
    const movement = resolveExercise(value, id)
    setTimed(movement ? !!movement.timed : step ? !!step.durationSeconds : timed)
  }
  function submit() {
    if (step) {
      const next = swap(session, step, name.trim(), exerciseId)
      save(timed === !!step.durationSeconds ? next : changeExercise(next, [step.slot], trackByTime(step, timed)))
    } else {
      const exercise = { name: name.trim(), exerciseId, sets: numeric(sets, true), reps: timed ? 1 : numeric(reps, true),
        ...timed && { durationSeconds: numeric(time, true) } }
      const next = update(session, {}, { added: [...session.nitkaLive?.added ?? [], exercise] })
      const all = steps(activity, next)
      const added = all.at(-1)!
      save(partner ? linkSuperset(next, all, [all.find(item => item.slot === partner.slot)!, added]) : selectStep(next, added))
    }
    done()
  }
  return <Page title={title} onBack={back} label={nameOf(activity)}
    footer={<Action title={title} icon={step ? 'repeat' : 'plus'} disabled={!valid} onPress={submit} />}>
    {step && <Text style={s.body}>Replace {step.name} for the remaining sets. Your plan and logged sets stay the same.</Text>}
    {partner && <Text style={s.body}>This joins the superset with {partner.name}.</Text>}
    <ExerciseField replacing={step} value={name} onChange={change} />
    {!step && <>
      <Segments options={[['reps', 'Reps'], ['time', 'Time']]} value={timed ? 'time' : 'reps'} change={value => setTimed(value === 'time')} />
      <View style={s.row}>
        <View style={s.grow}><TextField label="Sets" inputMode="numeric" value={sets} onChangeText={setSets} /></View>
        <View style={s.grow}><TextField label={timed ? 'Seconds' : 'Reps'} inputMode="numeric" value={target} onChangeText={timed ? setTime : setReps} /></View>
      </View>
    </>}
  </Page>
}
