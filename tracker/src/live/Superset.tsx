import { useLayoutEffect, useRef, useState, type ComponentRef } from 'react'
import { Text, View } from 'react-native'
import { ExerciseLink } from '../exercises/Details'
import { setText } from '../record'
import { Action, colors, Icon, Mark, styles as s, Tap, useDesktop } from '../ui'
import { clock, prescription, roundRest, type LiveSession, type SetEntry, type Step } from './model'
import { Previous, SetColumns, SetInputs, SetOptions, SetResult, type SetRows } from './SetFields'

interface Props {
  rows: SetRows[]
  fields: SetRows
  session: LiveSession
  edit: (entry: SetEntry) => void
  select: (step: Step) => void
  swap: (step: Step) => void
}

export function Superset({ rows, fields, session, edit, select, swap }: Props) {
  const desktop = useDesktop()
  const [expanded, setExpanded] = useState<number>()
  const [limit, setLimit] = useState(20)
  const focus = useRef<ComponentRef<typeof View>>(null)
  const active = fields.step
  const round = active.done
  const extra = round >= active.sets
  const members = rows.map(row => ({ ...row, work: row.step.logged.filter(item => !item.set.isWarmup) }))
  const showPrevious = rows.some(row => row.previous.length > 0)
  const total = Math.max(...members.map(({ step }) => step.sets))
  const rest = roundRest(rows.map(row => row.step), active)

  useLayoutEffect(() => {
    const row = focus.current
    if (row instanceof HTMLElement) row.scrollIntoView({ block: 'nearest' })
  }, [active.slot, round])

  function movement({ step, work, previous, recent, pending, change }: typeof members[number], index: number, roundIndex: number) {
    const current = roundIndex === round
    const focused = current && step === active
    if (roundIndex >= step.sets && !focused) return null
    const entry = work[roundIndex]
    const name = entry ? session.exercises![entry.exercise].name : step.name
    const value = pending(roundIndex)
    const hand = entry ? entry.set.kgPerHand != null : value.hand
    const prior = entry ? recent.indexOf(entry.set) : value.warm ? -1 : recent.length + roundIndex - step.done
    const label = name + (entry || !value.warm ? ' set ' + (roundIndex + 1) : ' warm-up')
    const canSelect = !entry && roundIndex === step.done && !focused
    const compact = desktop || name.length > 18
    const heading = <View style={[s.row, { gap: 7, minHeight: 44, flexShrink: 1 }]}>
      <View style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center',
        backgroundColor: focused ? colors.accent : 'transparent' }}>
        {entry ? <Icon name="check-circle" size={19} /> : <Text style={[s.strong, { fontSize: 14 }]}>
          {step.superset?.length === 1 ? step.superset : ''}{index + 1}
        </Text>}
      </View>
      <View style={{ flexShrink: 1 }}>
        <Text style={[current ? s.heading : s.strong, current && { fontSize: compact ? 21 : 25, lineHeight: compact ? 23 : 27 },
          !!entry && { color: colors.muted }]}>{name}</Text>
        {current && <Text style={s.detail}>{prescription(step, false)}</Text>}
      </View>
    </View>
    const suffix = desktop && hand ? 'each' : undefined
    const values = <>
      {!desktop && <SetColumns previous={showPrevious} hand={hand} />}
      <View style={[s.row, { gap: 7, minHeight: 44 }, !!suffix && !entry && { paddingBottom: 15 }]}>
        {showPrevious && <Previous set={previous[prior]} hand={!desktop && hand} />}
        {entry ? <SetResult set={entry.set} suffix={suffix} /> :
          <SetInputs row={label} value={value} active={focused} suffix={suffix} change={patch => change(roundIndex, patch)} />}
      </View>
    </>
    return <View key={step.slot} ref={focused ? focus : undefined} style={[s.rule, { paddingVertical: desktop ? 4 : 7, paddingLeft: 11 },
      focused && { borderLeftWidth: 3, borderLeftColor: colors.accent, paddingLeft: 8 },
      desktop && { flexDirection: 'row', alignItems: 'center', gap: 12 }]}>
      <View style={desktop && s.grow}>
        <View style={s.spread}>
          {canSelect ? <Tap label={'Select ' + label} onPress={() => select(step)} style={{ flexShrink: 1 }}>{heading}</Tap> : heading}
          {current && <ExerciseLink name={name} />}
          {entry ? <Tap label={'Edit ' + label} onPress={() => edit(entry)} style={{ ...s.touch, minWidth: desktop ? 40 : 60 }}>
            <Icon name="edit-2" size={16} />
          </Tap> : current && <Tap label={'Swap ' + step.name} onPress={() => swap(step)}
            style={{ ...s.touch, ...s.row, gap: 5, minWidth: desktop ? 40 : 60 }}>
            <Icon name="repeat" size={16} />{!desktop && <Text style={[s.strong, { fontSize: 14 }]}>Swap</Text>}
          </Tap>}
        </View>
        {current && name !== step.planned && <Text style={s.detail}>In place of {step.planned}</Text>}
        {current && !!step.notes && <MovementNote notes={step.notes} />}
      </View>
      <View style={desktop && { flex: 1.3 }}>
        {entry ? <Tap label={'Edit ' + label + ', ' + setText(entry.set)} onPress={() => edit(entry)}>{values}</Tap> : values}
      </View>
    </View>
  }

  function section(roundIndex: number) {
    const current = roundIndex === round
    const open = desktop || current || expanded === roundIndex
    const complete = members.every(({ step }) => step.sets <= roundIndex || step.done > roundIndex)
    const started = members.some(({ step }) => step.done > roundIndex)
    const label = 'Round ' + (roundIndex + 1)
    return <View key={roundIndex}>
      {desktop ? <View style={[s.row, { paddingLeft: 11 }]}>
        <Text style={[s.label, s.grow]}>{current && extra ? 'Extra set' : label}</Text>
        <View style={{ flex: 1.3 }}><SetColumns previous={showPrevious} hand={false} /></View>
      </View> : !current &&
        <Tap label={label} expanded={open} onPress={() => setExpanded(open ? undefined : roundIndex)}
          style={{ ...s.spread, ...s.rule, minHeight: 48 }}>
          <Text style={s.strong}>{label}</Text>
          <View style={s.row}>
            {complete && <Icon name="check" size={16} />}
            <Text style={s.detail}>{complete ? 'Logged' : started ? 'In progress' : 'Upcoming'}</Text>
            <Icon name={open ? 'chevron-up' : 'chevron-down'} size={17} />
          </View>
        </Tap>}
      {open && members.map((member, index) => movement(member, index, roundIndex))}
      {current && <SetOptions value={fields.pending(round)} change={patch => fields.change(round, patch)} />}
    </View>
  }

  const rounds = Array.from({ length: Math.min(total, limit) }, (_, i) => i)
  if (round >= rounds.length) rounds.push(round)
  return <>
    <View style={s.spread}>
      <View style={s.grow}>
        {!desktop && <Text style={s.label}>Superset {active.superset}</Text>}
        <Text accessibilityRole="header" style={[s.title, !desktop && { fontSize: 37, lineHeight: 40 }]}>
          {extra ? 'Extra set' : 'Round ' + (round + 1) + ' of ' + total}
        </Text>
        <Text style={s.detail}>{rest ? clock(rest) + ' rest after round' : 'No rest'}</Text>
      </View>
      <Mark size={desktop ? 58 : 46} />
    </View>
    {!desktop && section(round)}
    <View style={{ gap: desktop ? 12 : 0 }}>
      {rounds.map(i => (desktop || i !== round) && section(i))}
      {total > limit && <Action title="Show more rounds" tone="outline" onPress={() => setLimit(limit + 20)} />}
    </View>
  </>
}

function MovementNote({ notes }: { notes: string }) {
  const [open, setOpen] = useState(false)
  if (notes.length <= 45) return <Text style={s.detail}>{notes}</Text>
  return <Tap label={notes} expanded={open} onPress={() => setOpen(!open)} style={{ ...s.spread, minHeight: 44 }}>
    <Text numberOfLines={open ? undefined : 1} style={[s.detail, { flexShrink: 1 }]}>{notes}</Text>
    <Icon name={open ? 'chevron-up' : 'chevron-down'} size={16} />
  </Tap>
}
