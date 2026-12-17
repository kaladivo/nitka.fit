import { ScrollView, Text, View } from 'react-native'
import { monday } from '../../shared/dates'
import type { FitnessRecord } from '../../shared/types'
import Calendar from './Calendar'
import { activityIcon } from './Planner'
import { actual, dateText, type Entry, nameOf, target, ymd } from './record'
import { Action, colors, fonts, Icon, Mark, Row, styles, Tap } from './ui'

export const statuses = { completed: 'Completed', skipped: 'Skipped', in_progress: 'In progress' }
function ActivityRow({ item, onOpen }: { item: Entry; onOpen: () => void }) {
  const { activity, session } = item
  const active = session?.status === 'in_progress'
  const detail = session?.status === 'completed' ? actual(session) : target(activity)
  return <Tap label={nameOf(activity)} onPress={onOpen} style={{ ...styles.rule, gap: 5, paddingVertical: 20 }}>
    <View style={{ ...styles.row, gap: 8 }}>
      <Icon name={session?.status === 'completed' ? 'check-circle' : active ? 'play-circle' : activityIcon(activity.activity)}
        size={16} color={active ? colors.accent : colors.muted} />
      <Text style={styles.label}>{session ? statuses[session.status] : 'Planned'}</Text>
    </View>
    <View style={styles.spread}>
      <Text style={[styles.heading, styles.grow]}>{nameOf(activity)}</Text>
      <Icon name="arrow-up-right" />
    </View>
    {!!detail && <Text style={styles.detail}>{detail}</Text>}
  </Tap>
}

export default function Home({ record, entries, date, select, add, open, connect, restore }: {
  record: FitnessRecord; entries: Entry[]; date: string; select: (date: string) => void; add: () => void
  open: (item: Entry) => void; connect: () => void; restore: () => void
}) {
  const today = ymd()
  const current = entries.filter(item => item.date === date)
  const live = entries.filter(item => item.session?.status === 'in_progress' && item.date !== date)
  const week = record.plans.find(p => p.weekStart === monday(date))
  const empty = entries.length === 0
  return <ScrollView contentContainerStyle={[styles.page, {gap: 14}]}>
    <View style={styles.spread}>
      <Text style={{ fontFamily: fonts.body, fontSize: 24, fontWeight: '700', letterSpacing: -1.1, color: colors.ink }}>Nitka</Text>
      {date === today ? <Text style={styles.label}>{dateText(date)}</Text>
        : <Tap onPress={() => select(today)} style={{ ...styles.row, gap: 6, minHeight: 36 }}>
          <Icon name="rotate-ccw" size={15} /><Text style={styles.strong}>Today</Text>
        </Tap>}
    </View>
    <View style={[styles.spread, { marginTop: 6 }]}>
      <Text accessibilityRole="header" style={[styles.title, { fontSize: 74, lineHeight: 78, letterSpacing: -1.5 }]}>
        {date === today ? 'Today' : dateText(date, { weekday: 'short' }) + ' ' + Number(date.slice(-2))}
      </Text>
      <Mark size={71} />
    </View>
    <Calendar date={date} select={select} entries={entries} />
    {live.map(item => <Action key={item.session!.id} title={'Resume ' + nameOf(item.activity)} icon="play" tone="dark" onPress={() => open(item)} />)}
    {!!(week?.title || week?.focus || week?.notes) && <View style={{gap: 5}}>
      <Text style={styles.label}>{week.title || 'This week'}</Text>
      {!!week.focus && <Text style={styles.strong}>{week.focus}</Text>}
      {!!week.notes && <Text style={styles.detail}>{week.notes}</Text>}
    </View>}
    {current.length ? <View>{current.map(item =>
      <ActivityRow key={item.session?.id ?? item.activity.id} item={item} onOpen={() => open(item)} />)}
    </View> : <View style={{ gap: 7, marginVertical: 12 }}>
      <Text style={[styles.strong, { fontSize: 20, lineHeight: 26 }]}>
        {empty ? 'Plan your first session' : 'Nothing scheduled'}
      </Text>
      {empty && <Text style={styles.body}>Add a workout, a run or a few quiet minutes. You can also bring a plan from your assistant.</Text>}
    </View>}
    <Action title="Add activity" icon="plus" onPress={add} tone={current.length ? 'outline' : 'accent'} />
    {empty && <View>
      <Row icon="link" title="Connect ChatGPT or Claude" onPress={connect} />
      <Row icon="key" title="Restore a profile" onPress={restore} />
      <Text style={[styles.detail, { marginTop: 18 }]}>Your encrypted profile is ready. Save your recovery phrase in Settings to use it on another device.</Text>
    </View>}
  </ScrollView>
}
