import { useEffect, useState } from 'react'
import { ScrollView, Text, View } from 'react-native'
import { monday, shift } from '../../shared/dates'
import type { FitnessRecord, Session } from '../../shared/types'
import Calendar from './Calendar'
import { clock, running, seconds } from './live/model'
import { actual, dateText, type Entry, nameOf, statuses, target, ymd } from './record'
import { Action, colors, fonts, Icon, Mark, styles, Tap } from './ui'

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

function SessionLine({ item, onOpen }: { item: Entry; onOpen: () => void }) {
  const { activity, session } = item
  const status = session?.status
  const name = nameOf(activity)
  const label = status ? statuses[status] : 'Planned'
  const detail = session ? [label, actual(session)].filter(Boolean).join(' · ') : target(activity) || label
  return <Tap label={[name, label, dateText(item.date)].join(', ')} onPress={onOpen} style={{ ...styles.row, minHeight: 47, gap: 7, paddingVertical: 4 }}>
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

function AgendaDay({ date, items, open, add }: {
  date: string; items: Entry[]; open: (item: Entry) => void; add: () => void
}) {
  const today = date === ymd()
  const color = today || items.length ? colors.ink : colors.muted
  const day = dateText(date, { weekday: 'short' })
  return <View style={{ ...styles.rule, flexDirection: 'row', gap: 12, paddingVertical: 5, marginRight: -6 }}>
    <View accessibilityLabel={today ? 'Today, ' + dateText(date) : dateText(date)}
      style={{ width: 48, height: 49, justifyContent: 'center', alignItems: 'center', borderRadius: 9,
        backgroundColor: today ? colors.accent : 'transparent' }}>
      <Text style={{ ...styles.label, lineHeight: 15, color }}>{day}</Text>
      <Text style={{ fontFamily: fonts.display, fontSize: 28, lineHeight: 28, fontWeight: '700', color }}>{dayNumber(date)}</Text>
    </View>
    {items.length > 0 ? <>
      <View style={styles.grow}>
        {items.map(item => <SessionLine key={item.session?.id ?? item.activity.id} item={item} onOpen={() => open(item)} />)}
      </View>
      <Tap label={'Add activity on ' + dateText(date)} style={{ ...styles.touch, height: 49 }} onPress={add}>
        <Icon name="plus" color={today ? colors.ink : colors.muted} size={20} />
      </Tap>
    </> : <Tap label={today ? 'Add activity' : 'Add activity on ' + dateText(date)} onPress={add}
      style={{ ...styles.row, ...styles.grow, paddingRight: 10 }}>
      <Text style={[styles.grow, styles.strong]}>{today ? 'Add activity' : ''}</Text>
      <Icon name="plus" color={today ? colors.ink : colors.muted} size={20} />
    </Tap>}
  </View>
}

export default function Week({ record, entries, date, select, add, open, connect, restore }: {
  record: FitnessRecord; entries: Entry[]; date: string; select: (date: string) => void; add: (date: string) => void
  open: (item: Entry) => void; connect: () => void; restore: () => void
}) {
  const [month, setMonth] = useState(false)
  const today = ymd()
  const start = monday(date)
  const end = shift(start, 6)
  const from = start.slice(0, 7) === end.slice(0, 7) ? dayNumber(start) : shortDate(start)
  const live = entries.filter(item => item.session?.status === 'in_progress' && (item.date < start || item.date > end))
  const week = record.plans.find(p => p.weekStart === start)
  const days = Array.from({ length: 7 }, (_, index) => shift(start, index))
  const current = start === monday(today)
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
      <View style={{ ...styles.row, gap: 0, marginRight: -6 }}>
        {[-1, 1].map(n => <Tap key={n} label={n < 0 ? 'Previous week' : 'Next week'}
          style={styles.touch} onPress={() => { select(shift(date, n * 7)); setMonth(false) }}>
          <Icon name={n < 0 ? 'chevron-left' : 'chevron-right'} size={23} />
        </Tap>)}
      </View>
    </View>
    {live.map(item => <View key={item.session!.id} style={{ paddingVertical: 8 }}>
      <Action title={'Resume ' + nameOf(item.activity)} icon="play" tone="dark" onPress={() => open(item)} />
    </View>)}
    {!!(week?.title || week?.focus || week?.notes) && <View style={{ ...styles.rule, gap: 5, paddingVertical: 12 }}>
      {!!week.title && <Text style={styles.strong}>{week.title}</Text>}
      {!!week.focus && <Text style={styles.body}>{week.focus}</Text>}
      {!!week.notes && <Text style={styles.detail}>{week.notes}</Text>}
    </View>}
    {days.map(value => <AgendaDay key={value} date={value} items={entries.filter(item => item.date === value)}
      add={() => add(value)} open={open} />)}
    {!entries.length && <View style={{ paddingTop: 18, gap: 7 }}>
      <Text style={styles.strong}>Plan your first week</Text>
      <Text style={styles.detail}>Tap + to add a session or bring your plan from an assistant.</Text>
      <Tap label="Connect ChatGPT or Claude" style={{ ...styles.row, minHeight: 44, gap: 8 }} onPress={connect}>
        <Icon name="link" size={17} /><Text style={styles.strong}>Connect ChatGPT or Claude</Text>
      </Tap>
      <Tap label="Restore a profile" style={{ ...styles.row, minHeight: 44, gap: 8 }} onPress={restore}>
        <Icon name="key" size={17} /><Text style={styles.strong}>Restore a profile</Text>
      </Tap>
      <Text style={styles.detail}>Save your recovery phrase in Settings.</Text>
    </View>}
  </ScrollView>
}
