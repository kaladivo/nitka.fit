import { useEffect, useState } from 'react'
import { ScrollView, Text, useWindowDimensions, View } from 'react-native'
import { monday, shift } from '../../shared/dates'
import type { FitnessRecord, Session } from '../../shared/types'
import Calendar from './Calendar'
import { Scale } from './live/Frame'
import { clock, running, seconds } from './live/model'
import { actual, dateText, type Entry, nameOf, statuses, target, ymd } from './record'
import { Action, colors, fonts, Icon, Mark, styles, Tap, useDesktop } from './ui'

const shortDate = (date: string) => dateText(date, { day: 'numeric', month: 'short' })
const dayNumber = (date: string) => Number(date.slice(-2))

function LiveDetail({ session }: { session: Session }) {
  const [now, setNow] = useState(Date.now)
  const active = running(session)
  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [active])
  const measures = actual(session)
  return <Text style={{ ...styles.detail, fontSize: 13, lineHeight: 18, color: colors.warning, fontVariant: ['tabular-nums'] }}>
    {[active ? 'Live' : 'Paused', clock(seconds(session, now)), measures].filter(Boolean).join(' · ')}
  </Text>
}

function SessionLine({ item, onOpen, desktop }: { item: Entry; onOpen: () => void; desktop: boolean }) {
  const split = useWindowDimensions().width >= 1180
  const { activity, session } = item
  const status = session?.status
  const name = nameOf(activity)
  const label = status ? statuses[status] : 'Planned'
  const detail = session ? [label, actual(session)].filter(Boolean).join(' · ') : target(activity) || label
  return <Tap label={[name, label, dateText(item.date)].join(', ')} onPress={onOpen}
    style={{ ...styles.row, minHeight: 47, gap: 7, paddingVertical: 4,
      ...(desktop && { width: split ? '47%' : '100%', minWidth: 0, paddingHorizontal: 8, borderRadius: 6 }) }}>
    <View style={styles.grow}>
      <Text style={[styles.strong, { lineHeight: 20 }, status === 'skipped' && { color: colors.muted, textDecorationLine: 'line-through' }]}>
        {name}
      </Text>
      {session?.status === 'in_progress' ? <LiveDetail session={session} /> :
        <Text style={[styles.detail, { fontSize: 13, lineHeight: 18 }]}>{detail}</Text>}
    </View>
    <Icon name={status === 'in_progress' ? 'play-circle' : 'chevron-right'} size={17}
      color={status === 'in_progress' ? colors.accent : colors.muted} />
  </Tap>
}

function AgendaDay({ date, items, open, add, desktop, selected }: {
  date: string; items: Entry[]; open: (item: Entry) => void; add: () => void; desktop: boolean; selected: boolean
}) {
  const today = date === ymd()
  const color = today || items.length ? colors.ink : colors.muted
  const day = dateText(date, { weekday: 'short' })
  const showAdd = today && !desktop
  return <View style={{ ...styles.rule, flexDirection: 'row', gap: 12,
    paddingVertical: desktop ? 11 : 5, marginRight: desktop ? 0 : -6 }}>
    <View accessibilityLabel={today ? 'Today, ' + dateText(date) : dateText(date)}
      style={{ width: 48, height: 49, justifyContent: 'center', alignItems: 'center', borderRadius: 9,
        borderWidth: desktop && selected && !today ? 1 : 0, borderColor: colors.ink,
        backgroundColor: today ? colors.accent : 'transparent' }}>
      <Text style={{ ...styles.label, lineHeight: 15, color }}>{day}</Text>
      <Text style={{ fontFamily: fonts.display, fontSize: 28, lineHeight: 28, fontWeight: '700', color }}>{dayNumber(date)}</Text>
    </View>
    {items.length > 0 ? <>
      <View style={[styles.grow, desktop && { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8 }]}>
        {items.map(item => <SessionLine desktop={desktop} key={item.session?.id ?? item.activity.id} item={item} onOpen={() => open(item)} />)}
      </View>
      <Tap label={'Add activity on ' + dateText(date)} style={{ ...styles.touch, height: 49 }} onPress={add}>
        <Icon name="plus" color={today ? colors.ink : colors.muted} size={20} />
      </Tap>
    </> : <Tap label={showAdd ? 'Add activity' : 'Add activity on ' + dateText(date)} onPress={add}
      style={{ ...styles.row, ...styles.grow, paddingRight: 10 }}>
      <Text style={[styles.grow, styles.strong]}>{showAdd ? 'Add activity' : ''}</Text>
      <Icon name="plus" color={today ? colors.ink : colors.muted} size={20} />
    </Tap>}
  </View>
}

export default function Week({ record, entries, date, select, add, open, connect }: {
  record: FitnessRecord; entries: Entry[]; date: string; select: (date: string) => void; add: (date: string) => void
  open: (item: Entry) => void; connect: () => void
}) {
  const desktop = useDesktop()
  const [month, setMonth] = useState(false)
  const today = ymd()
  const start = monday(date)
  const end = shift(start, 6)
  const from = start.slice(0, 7) === end.slice(0, 7) ? dayNumber(start) : shortDate(start)
  const live = entries.filter(item => item.session?.status === 'in_progress' && (item.date < start || item.date > end))
  const week = record.plans.find(p => p.weekStart === start)
  const days = Array.from({ length: 7 }, (_, index) => shift(start, index))
  const current = start === monday(today)
  const scheduled = entries.filter(item => item.date >= start && item.date <= end)
  const completed = scheduled.filter(item => item.session?.status === 'completed').length
  const arrows = <View style={{ ...styles.row, gap: 0, marginRight: desktop ? 0 : -6 }}>
    {[-1, 1].map(n => <Tap key={n} label={n < 0 ? 'Previous week' : 'Next week'}
      style={styles.touch} onPress={() => { select(shift(date, n * 7)); setMonth(false) }}>
      <Icon name={n < 0 ? 'chevron-left' : 'chevron-right'} size={23} />
    </Tap>)}
  </View>
  const agenda = <>
    {live.map(item => <View key={item.session!.id} style={{ paddingVertical: 8 }}>
      <Action title={'Resume ' + nameOf(item.activity)} icon="play" tone="dark" onPress={() => open(item)} />
    </View>)}
    {!!(week?.title || week?.focus || week?.notes) && <View style={{ ...styles.rule, gap: 5, paddingVertical: 12 }}>
      {!!week.title && <Text style={styles.strong}>{week.title}</Text>}
      {!!week.focus && <Text style={styles.body}>{week.focus}</Text>}
      {!!week.notes && <Text style={styles.detail}>{week.notes}</Text>}
    </View>}
    {days.map(value => <AgendaDay desktop={desktop} selected={value === date} key={value} date={value} items={scheduled.filter(item => item.date === value)}
      add={() => add(value)} open={open} />)}
  </>
  const intro = !entries.length && <View style={{ paddingTop: desktop ? 0 : 18, gap: 7 }}>
    <Text style={styles.strong}>Plan your first week</Text>
    <Text style={styles.detail}>Choose + to add a session or bring your plan from an assistant.</Text>
    <Tap label="Connect ChatGPT or Claude" style={{ ...styles.row, minHeight: 44, gap: 8 }} onPress={connect}>
      <Icon name="link" size={17} /><Text style={styles.strong}>Connect ChatGPT or Claude</Text>
    </Tap>
  </View>
  if (desktop) return <ScrollView contentContainerStyle={styles.desktopPage}>
    <View style={[styles.spread, { flexWrap: 'wrap' }]}>
      <View style={[styles.row, { flexWrap: 'wrap', gap: 18 }]}>
        <Text accessibilityRole="header" style={[styles.title, styles.desktopTitle]}>{from}–{shortDate(end)}</Text>
        {arrows}
        {!current && <Tap label="Today" onPress={() => select(today)} style={styles.touch}>
          <Text style={styles.strong}>Today</Text>
        </Tap>}
      </View>
      <Action title="Add activity" icon="plus" onPress={() => add(date)} />
    </View>
    <View style={styles.columns}>
      <View style={[styles.grow, { borderTopWidth: 1, borderColor: colors.ink }]}>{agenda}</View>
      <View style={styles.aside}>
        <Calendar date={date} entries={entries} select={select} />
        {intro}
        {!!scheduled.length && <Scale ratio={completed / scheduled.length}
          left="Sessions complete" right={completed + ' / ' + scheduled.length} />}
      </View>
    </View>
  </ScrollView>
  return <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: 22 }}>
    <View style={styles.spread}>
      <View style={{ ...styles.row, gap: 8 }}>
        <Mark size={30} />
        <Text style={{ fontFamily: fonts.body, fontSize: 23, fontWeight: '700', letterSpacing: -0.9, color: colors.ink }}>Nitka</Text>
      </View>
      <View style={{ ...styles.row, gap: 12 }}>
        <Text style={styles.label}>{start.slice(0, 4)}</Text>
        {!current && <Tap label="Today" onPress={() => { select(today); setMonth(false) }} style={styles.touch}>
          <Text style={styles.strong}>Today</Text>
        </Tap>}
        <Tap label={month ? 'Show week' : 'Show month'} onPress={() => setMonth(!month)}
          style={{ ...styles.row, minHeight: 44, gap: 6 }}>
          <Icon name="calendar" size={16} />
          <Text style={styles.detail}>{month ? 'Week' : 'Month'}</Text>
        </Tap>
      </View>
    </View>
    {month && <Calendar date={date} entries={entries} select={value => { select(value); setMonth(false) }} />}
    <View style={{ ...styles.spread, paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.ink }}>
      <Text accessibilityRole="header" style={[styles.title, styles.grow, { fontSize: 39, lineHeight: 42 }]}>
        {from}–{shortDate(end)}
      </Text>
      {arrows}
    </View>
    {agenda}
    {intro}
  </ScrollView>
}
