import { useEffect, useMemo, useRef, useState } from 'react'
import { AccessibilityInfo, BackHandler, Platform, Text, useWindowDimensions, View } from 'react-native'
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake'
import { isWorking, trackByTime, type QueuedSet } from '../../../shared/workout'
import type { LoggedSet } from '../../../shared/types'
import { id, nameOf, setText, timestamp } from '../record'
import { Action, Icon, Mark, Page, styles as s, Tap, useDesktop } from '../ui'
import { ExerciseLink } from '../exercises/Details'
import { exerciseHistory } from '../exercises/library'
import { Hold, LastEffort, Rest, RestLine } from './Dock'
import { fieldsOf, fieldText, hasLoad, isCurrent, loadPatch, placeOf, typedPatch, usesHands, validField, type CellEntry, type Place } from './entry'
import { ExerciseList } from './ExerciseList'
import { ChangeExercise, Note, Pair } from './ExercisePages'
import { Strip } from './Strip'
import { Frame, useReveal, type Controls } from './Frame'
import { Keypad } from './Keypad'
import {
  addDrop, barFor, changeExercise, clock, editPending, editSet, exerciseNote, heldStep, holdSeconds, lastSet, linkSuperset, logSet, moveExercise, nextStep, noteExercise,
  prescription, previousSets, removedExercises, removeExercise, reopenSet, running, selectStep, setsFor, setToRate, startHold, steps, stopHold,
  unlinkSuperset, upcomingSets, update, warmupsToAdd, type LiveSession, type SetEntry, type Step,
} from './model'
import { suspicious } from './records'
import { LoggedExercises } from './SetEditor'
import { SetTable, type Member, type SetActions } from './SetTable'
import { ExerciseSheet, kindFlags, PendingSheet, type ExerciseActions } from './Sheets'
import { Superset } from './Superset'

export type StrengthPage = 'list' | { swap: string } | { pair: string } | { note: string } | 'add' | { add: string }

export default function Strength(controls: Controls & {
  page?: StrengthPage; open: (page: StrengthPage) => void; log: () => void
}) {
  const { activity, record, session, save, finish, edit, elapsed } = controls
  const { page, open: setPage, back, log: returnToLog } = controls
  const desktop = useDesktop()
  const { width } = useWindowDimensions()
  const reveal = useReveal()
  const [typing, setEntry] = useState<CellEntry>()
  const [sheet, setSheet] = useState<Place | { slot: string }>()
  const [bars, setBars] = useState<Record<string, number>>({})
  const [doubtful, setDoubtful] = useState<{ slot: string; index: number; load: number; heaviest: number }>()
  const lastTap = useRef(0)
  const latestCommit = useRef(() => {})
  const latestClose = useRef(() => {})
  useEffect(() => {
    if (desktop && page === 'list') back()
  }, [desktop, page, back])

  const list = useMemo(() => steps(activity, session), [activity, session])
  const removed = useMemo(() => removedExercises(activity, session), [activity, session])
  const step = nextStep(list, session)
  const group = step?.superset ? list.filter(item => item.superset === step.superset) : step ? [step] : []
  const members = useMemo(() => group.map((item): Member => {
    const previous = previousSets(record.sessions, item)
    const recent = setsFor(session, item)
    return { step: item, previous, recent, past: exerciseHistory(record.sessions, item).flatMap(past => past.sets),
      upcoming: upcomingSets(item, previous, recent) }
  }), [list, step, record.sessions, session])
  const member = members.find(item => item.step === step)
  const paused = !running(session)
  const held = holdSeconds(session, Date.now())
  const holdStep = heldStep(list, session)
  const holding = !!holdStep
  useEffect(() => {
    if (!holding) return
    void activateKeepAwakeAsync('hold').catch(() => {})
    return () => { void deactivateKeepAwake('hold').catch(() => {}) }
  }, [holding])
  const find = (slot: string) => list.find(item => item.slot === slot)
  const entry = typing && isCurrent(typing, list) ? typing : undefined

  const patchPending = (source: LiveSession, item: Step, index: number, patch: QueuedSet) =>
    editPending(source, item, item.pending.map((set, i) => i === index ? { ...set, rir: undefined, ...patch } : set))

  // Everything that leaves the entry field goes through here, so typed values are never lost.
  function committed(): LiveSession {
    const item = entry && find(entry.slot)
    const set = item && members.find(other => other.step === item)?.upcoming[entry.index]
    const patch = entry && set && typedPatch(set, entry)
    return patch ? patchPending(session, item!, entry.index, patch) : session
  }
  function commit() {
    const next = committed()
    if (next !== session) save(next)
  }
  // The workout can change while the timer waits, so it runs the newest commit.
  useEffect(() => { latestCommit.current = commit; latestClose.current = close })
  useEffect(() => {
    if (!entry?.text) return
    const timer = setTimeout(() => latestCommit.current(), 700)
    return () => clearTimeout(timer)
  }, [entry?.text, entry?.hand])
  function close() {
    commit()
    setEntry(undefined)
  }

  const keypadOpen = !!entry && Platform.OS === 'android'
  useEffect(() => {
    if (!keypadOpen) return
    const back = BackHandler.addEventListener('hardwareBackPress', () => { latestClose.current(); return true })
    return () => back.remove()
  }, [keypadOpen])

  function upcomingIn(source: LiveSession, slot: string) {
    const all = steps(activity, source)
    const item = all.find(other => other.slot === slot)!
    return { all, item, sets: upcomingSets(item, previousSets(record.sessions, item), setsFor(source, item)) }
  }
  const unfinished = !!entry && !validField(entry.field, entry.text)
  function log(target: Step, index: number, sure = false) {
    if (paused || holding || unfinished) return
    const source = committed()
    const { all, item, sets } = upcomingIn(source, target.slot)
    const set = sets[index]
    if (!set) return
    setEntry(undefined)
    const heaviest = !sure && suspicious(set, [...setsFor(source, item), ...exerciseHistory(record.sessions, item).flatMap(past => past.sets)])
    if (heaviest) {
      setDoubtful({ slot: item.slot, index, load: (set.kgPerHand ?? set.kg)!, heaviest })
      if (source !== session) save(source)
      return
    }
    const from = item.slot === step?.slot ? source : selectStep(source, item)
    save(logSet(from, all, item, { ...set, id: id(), completedAt: timestamp() }, Date.now(), index), 'set')
    AccessibilityInfo.announceForAccessibility(item.name + ', ' + setText(set) + ', logged')
  }
  // Buttons change under your thumb, so a quick second tap must not press the next one.
  const once = <Args extends unknown[]>(action: (...args: Args) => void) => (...args: Args) => {
    if (Date.now() - lastTap.current < 600) return
    lastTap.current = Date.now()
    action(...args)
  }
  function begin(target: Step) {
    if (holding || unfinished) return
    const source = committed()
    setEntry(undefined)
    const { item, sets } = upcomingIn(source, target.slot)
    save(startHold(target.slot === step?.slot ? source : selectStep(source, item), item, sets[0]), 'set')
  }
  function endHold(target: Step) {
    const source = committed()
    setEntry(undefined)
    const { all, item } = upcomingIn(source, target.slot)
    save(stopHold(source, all, item, { ...source.nitkaLive!.hold!.set, id: id(), completedAt: timestamp() }), 'set')
  }
  function select(item: Step) {
    setEntry(undefined)
    save(selectStep(committed(), item))
    if (page === 'list') back()
  }

  const actions: SetActions = {
    focus(item, index, field) {
      // The hold takes the keypad's place.
      if (holding && Platform.OS !== 'web') return
      const source = committed()
      if (source !== session) save(source)
      const { item: target, sets } = upcomingIn(source, item.slot)
      const set = sets[index]
      const hand = hasLoad(set) ? set.kgPerHand != null : handOf(item)
      setEntry({ ...placeOf(target, index), field, text: fieldText(set, field), hand, fresh: true })
    },
    type: text => setEntry(current => current && { ...current, text, fresh: false }),
    commit: close,
    log: once(log),
    reopen: once((item: SetEntry) => { setEntry(undefined); save(reopenSet(activity, committed(), item)) }),
    edit(item) { close(); edit(item) },
    options(item, index) { close(); setSheet(placeOf(item, index)) },
    add(item, kind) {
      const source = committed()
      setEntry(undefined)
      const current = steps(activity, source).find(other => other.slot === item.slot)!
      if (kind === 'drop') return save(addDrop(source, current))
      const warmups = Array.from({ length: warmupsToAdd(current) }, () => ({ isWarmup: true }))
      const sets = kind === 'warmup' ? [...warmups, ...current.pending] : [...current.pending, {}]
      save(selectStep(editPending(source, current, sets), { ...current, pending: sets }))
    },
  }
  const exerciseActions: ExerciseActions = {
    // Any member can close a superset's round, so they share one rest.
    rest: (item, restSec) => save(changeExercise(session,
      list.filter(other => other === item || item.superset && other.superset === item.superset).map(other => other.slot), { restSec })),
    time: (item, timed) => save(changeExercise(session, [item.slot], trackByTime(item, timed))),
    hands(item, perHand) {
      const { sets } = upcomingIn(session, item.slot)
      const first = sets.findIndex(set => isWorking(set) && hasLoad(set))
      // Sets you haven't changed follow the first one. Drops before it continue a logged set instead.
      const pending = item.pending.map((set, i) => hasLoad(sets[i]) && (i === first || set.isDrop && (first < 0 || i < first) || set.kg != null || set.kgPerHand != null)
        ? { ...set, ...loadPatch(sets[i].kgPerHand ?? sets[i].kg!, perHand) } : set)
      save(changeExercise(editPending(session, item, pending), [item.slot], { perHand }))
    },
    swap: item => setPage({ swap: item.slot }),
    link: (item, partner) => save(linkSuperset(session, list, [item, partner])),
    pair: item => setPage({ pair: item.slot }),
    unlink: item => save(unlinkSuperset(session, list, item)),
    move: (item, by) => save(moveExercise(session, list, item, by)),
    note: item => setPage({ note: item.slot }),
    remove: item => save(removeExercise(session, list, item)),
  }
  const handOf = (item: Step) => usesHands({ step: item, upcoming: upcomingIn(session, item.slot).sets,
    recent: setsFor(session, item), previous: previousSets(record.sessions, item) })
  const noteBefore = (item: Step) => exerciseHistory(record.sessions, item).find(past => past.note)?.note
  const sheetStep = sheet && find(sheet.slot)
  const hide = () => setSheet(undefined)
  const sheets = sheetStep && (!('index' in sheet)
    ? <ExerciseSheet step={sheetStep} hand={handOf(sheetStep)} list={list} session={session} actions={exerciseActions} close={hide} />
    : isCurrent(sheet, list) && <PendingSheet step={sheetStep} index={sheet.index} close={hide}
        change={kind => save(patchPending(session, sheetStep, sheet.index, kindFlags(kind)))}
        remove={() => { hide(); save(editPending(session, sheetStep, sheetStep.pending.filter((_, i) => i !== sheet.index))) }} />)
  const options = (item: Step) => { close(); setSheet({ slot: item.slot }) }

  if (typeof page === 'object' && 'swap' in page) {
    const target = find(page.swap)
    if (!target) return <Page title="Exercise changed" onBack={back}><Text style={s.body}>Choose another exercise to swap.</Text></Page>
    return <ChangeExercise controls={controls} step={target} back={back} done={returnToLog} />
  }
  if (typeof page === 'object' && 'pair' in page) {
    const target = find(page.pair)
    if (!target) return <Page title="Exercise changed" onBack={back}><Text style={s.body}>Choose another exercise to superset.</Text></Page>
    return <Pair step={target} list={list} back={back} add={() => setPage({ add: target.slot })} done={partners => {
      save(linkSuperset(session, list, [target, ...partners]))
      returnToLog()
    }} />
  }
  const noted = typeof page === 'object' && 'note' in page && find(page.note)
  if (noted) return <Note step={noted} text={exerciseNote(session, noted) ?? noteBefore(noted) ?? ''} back={back}
    done={text => { save(noteExercise(session, noted, text)); back() }} />
  const adding = typeof page === 'object' && 'add' in page
  if (page === 'add' || adding) return <ChangeExercise controls={controls} back={back} done={returnToLog}
    partner={adding ? find(page.add) : undefined} />

  const total = list.reduce((sum, ex) => sum + ex.sets, 0)
  const done = list.reduce((sum, ex) => sum + Math.min(ex.done, ex.sets), 0)
  // An assistant can log exercises that are not part of this workout.
  const shown = new Set(list.flatMap(ex => ex.logged.map(item => item.exercise)))
  const hasUnplanned = !!session.exercises?.some((result, i) => result.sets.length && !shown.has(i))
  const unplanned = hasUnplanned && <View><LoggedExercises session={session} edit={edit} except={shown} /></View>
  const exercises = <>
    <ExerciseList list={list} active={step} removed={removed} select={select} options={options} add={() => setPage('add')}
      restore={slot => save(changeExercise(session, [slot], { removed: false }))} />
    {unplanned}
    {!!activity.notes && <Text style={s.body}>{activity.notes}</Text>}
  </>
  if (page === 'list' && !desktop) return <Page title="Exercises" label={done + ' of ' + total + ' sets'} onBack={back}>{exercises}{sheets}</Page>
  const sidebar = desktop && <><Text style={s.heading}>{nameOf(activity)}</Text>{exercises}</>
  const strip = !desktop && !!list.length && <Strip list={list} active={step} select={select} openList={() => setPage('list')} add={() => setPage('add')} />

  const rated = setToRate(list, session)
  const ratedStep = rated && list.find(item => item.logged.some(other => other.set === rated.set))
  const effort = rated && !rated.set.isWarmup && !rated.set.durationSeconds && <LastEffort key={rated.set.id} set={rated.set}
    open={() => ratedStep ? select(ratedStep) : edit(rated)}
    undo={ratedStep && rated.set === lastSet(session)?.set ? () => actions.reopen(rated) : undefined}
    name={session.exercises![rated.exercise].name + (rated.set.isDrop ? ' · drop set' : ratedStep ? ' · set ' + ratedStep.done : '')}
    change={once((rir?: number) => save(editSet(activity, committed(), rated, { ...rated.set, rir })))} />

  const holdDock = held !== undefined && holdStep
    && <Hold held={held} target={session.nitkaLive!.hold!.set.durationSeconds} name={holdStep.name}
      stop={once(() => endHold(holdStep))} cancel={() => save(update(session, {}, { hold: undefined }))} />

  if (!step || !member) return <Frame controls={controls} holding={holding} sidebar={sidebar} action={holdDock || <View style={{ gap: 12 }}>
    {effort}
    {list.length ? <Action title="Finish session" icon="check" onPress={once(finish)} /> : <Action title="Add exercise" icon="plus" onPress={() => setPage('add')} />}
  </View>}>
    {strip}
    <View style={s.spread}>
      <Text accessibilityRole="header" style={[s.title, desktop && s.desktopTitle, s.grow]}>{list.length ? 'All sets logged' : nameOf(activity)}</Text>
      <Mark size={65} />
    </View>
    {list.length ? <Text style={s.body}>{done} {done === 1 ? 'set' : 'sets'} in {clock(elapsed)}. Finish here, or tap an exercise to add another set.</Text>
      : !hasUnplanned && <Text style={s.body}>Add your first exercise to start logging sets.</Text>}
    {!desktop && !!list.length && <ExerciseList list={list} removed={removed} select={select} options={options} add={() => setPage('add')}
      restore={slot => save(changeExercise(session, [slot], { removed: false }))} />}
    {!desktop && unplanned}
    {sheets}
  </Frame>

  const { upcoming } = member
  const active = upcoming[0]
  const number = step.done + 1
  const logLabel = (set: LoggedSet) => step.superset ? 'Log ' + step.name + (set.isWarmup ? ' warm-up' : set.isDrop ? ' drop set' : '')
    : set.isWarmup ? 'Log warm-up' : set.isDrop ? 'Log drop set' : 'Log set ' + number
  const summary = (set: LoggedSet) => [fieldText(set, 'load') && fieldText(set, 'load') + (set.kgPerHand != null ? ' kg/hand' : ' kg'),
    fieldText(set, set.durationSeconds ? 'time' : 'reps')].filter(Boolean).join(' × ') + (set.durationSeconds || fieldText(set, 'load') ? '' : set.reps === 1 ? ' rep' : ' reps')
  const following = list.find(item => item !== step && item.pending.length)

  function primary() {
    if (!step) return
    if (!active) return following ? <Action title={'Next · ' + following.name} icon="arrow-right" onPress={once(() => select(following))} />
      : <Action title="Finish session" icon="check" onPress={once(finish)} />
    if (active.durationSeconds) return <Action title={'Start ' + (step.superset ? step.name + ' · ' : '') + clock(active.durationSeconds) + (active.kg || active.kgPerHand ? ' · ' + fieldText(active, 'load') + (active.kgPerHand != null ? ' kg/hand' : ' kg') : '')}
      icon="play" onPress={once(() => begin(step))} />
    // A long button may only wrap before the weight.
    const values = summary(active).replaceAll(' ', '\u00a0').replace('/', '/\u2060')
    return <Action title={logLabel(active) + ' · ' + values} icon="check" onPress={once(() => log(step, 0))} />
  }
  const { restStart = 0, restEnd = 0 } = session.nitkaLive ?? {}
  const entryStep = entry && find(entry.slot)
  const entrySet = entry && members.find(item => item.step === entryStep)?.upcoming[entry.index]
  const keypad = Platform.OS !== 'web' && entry && entryStep && entrySet && <Keypad key={entry.slot + entry.index} entry={entry}
    change={next => setEntry({ ...entry, ...next })} bar={bars[entryStep.slot] ?? barFor(entryStep)}
    setBar={bar => setBars({ ...bars, [entryStep.slot]: bar })} done={once(close)}
    next={fieldsOf(entrySet).at(-1) === entry.field ? undefined : () => actions.focus(entryStep, entry.index, fieldsOf(entrySet).at(-1)!)}
    log={entry.index === 0 && !entrySet.durationSeconds ? once(() => log(entryStep, 0)) : undefined} />
  const resting = restEnd > restStart && elapsed - restEnd < 600
  const doubt = doubtful && members.find(item => item.step.slot === doubtful.slot)
  const doubtSet = doubt?.upcoming[doubtful!.index]
  const confirming = doubtSet && (doubtSet.kgPerHand ?? doubtSet.kg) === doubtful?.load
  const dock = holdDock || (keypad ? <View style={{ gap: 6 }}>{resting && <RestLine elapsed={elapsed} end={restEnd} />}{keypad}</View> : <View style={{ gap: 10 }}>
      {effort}
      {resting && <Rest elapsed={elapsed} start={restStart} end={restEnd} change={end => save(update(session, {}, { restEnd: end }))} />}
      {confirming ? <Action title={`Log ${doubtful!.load} ${doubtSet.kgPerHand != null ? 'kg/hand' : 'kg'}? Heaviest is ${doubtful!.heaviest}`} tone="dark" icon="alert-triangle"
        onPress={once(() => { setDoubtful(undefined); log(doubt!.step, doubtful!.index, true) })} /> : primary()}
    </View>)

  const notes = (item: Step) => {
    const note = exerciseNote(session, item)
    const before = noteBefore(item)
    return <>
      {item.name !== item.planned && <Text style={s.detail}>In place of {item.planned}</Text>}
      {!!item.notes && <Text style={s.detail}>{item.notes}</Text>}
      {note ? <Text style={s.detail}>Note · {note}</Text> : !!before && <Text style={s.detail}>Last time · {before}</Text>}
    </>
  }
  const shared = { session, entry, paused: paused || holding, actions, reveal: reveal.reveal }
  if (members.length > 1) return <Frame key={'superset:' + step.superset} controls={controls} holding={holding} sidebar={sidebar} nav={strip} action={dock} reveal={reveal}>
    <Superset {...shared} members={members} active={step} options={options} select={select} notes={notes} />
    {sheets}
  </Frame>

  const compact = width < 360 || (!desktop && width <= 430 && step.name.length > 14)
  const rest = step.restSec ?? 90
  return <Frame key={step.slot} controls={controls} holding={holding} sidebar={sidebar} nav={strip} action={dock} reveal={reveal}>
    <View style={{ gap: 2 }}>
      <View style={s.spread}>
        <ExerciseLink name={step.name} exerciseId={step.exerciseId}>
          <Text accessibilityRole="header" style={[s.title, { flexShrink: 1 }, desktop && s.desktopTitle, compact && { fontSize: 34, lineHeight: 36 }]}>{step.name}</Text>
        </ExerciseLink>
        <Tap label={step.name + ' options'} onPress={() => options(step)} style={{ ...s.touch, marginRight: -6 }}><Icon name="more-horizontal" size={24} /></Tap>
      </View>
      <View style={s.spread}>
        <Text style={[s.detail, { flexShrink: 1 }]}>{step.sets} × {prescription(step, false)}</Text>
        <Tap label={'Change rest, ' + (rest ? clock(rest) : 'no rest')} onPress={() => options(step)} style={{ ...s.row, gap: 6, minHeight: 44 }}>
          <Icon name="clock" size={15} /><Text style={[s.strong, { fontSize: 15 }]}>{rest ? clock(rest) + ' rest' : 'No rest'}</Text>
        </Tap>
      </View>
      {notes(step)}
    </View>
    <SetTable {...shared} member={member} current />
    {sheets}
  </Frame>
}
