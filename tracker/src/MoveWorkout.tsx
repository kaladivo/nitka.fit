import { useState } from 'react'
import { Text } from 'react-native'
import { shift } from '../../shared/dates'
import type { Activity } from '../../shared/types'
import Calendar from './Calendar'
import { dateText, nameOf, type Entry, ymd } from './record'
import { Action, Page, styles } from './ui'

export default function MoveWorkout({ activity, entries, back, move }: {
  activity: Activity; entries: Entry[]; back: () => void; move: (date: string) => void
}) {
  const [date, select] = useState(() => shift(activity.date, 1))
  const other = entries.filter(e => !e.session && e.date === date && e.activity.id !== activity.id)
  return <Page title="Move workout" label={nameOf(activity)} onBack={back}
    footer={<Action title="Save change" icon="check" disabled={date <= ymd() || date === activity.date} onPress={() => move(date)} />}>
    <Text style={styles.strong}>{dateText(activity.date)} → {dateText(date)}</Text>
    <Calendar date={date} select={select} entries={entries} />
    <Text style={styles.detail}>{date <= ymd() ? 'Choose a future date.' : other.length
      ? 'Also planned that day: ' + other.map(e => nameOf(e.activity)).join(', ') + '. You’ll get one shared reminder.'
      : 'Only this workout will move. Your reminder time stays the same.'}</Text>
  </Page>
}
