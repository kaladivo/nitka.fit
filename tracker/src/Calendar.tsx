import { useState } from 'react'
import { Text, View } from 'react-native'
import { monday, shift } from '../../shared/dates'
import { dateText, day, ymd, type Entry } from './record'
import { colors, fonts, Icon, styles, Tap } from './ui'

function monthChange(date: string, delta: number) {
  const d = day(date)
  const n = d.getDate()
  d.setDate(1)
  d.setMonth(d.getMonth() + delta)
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
  d.setDate(Math.min(last, n))
  return ymd(d)
}

export default function Calendar({ date, select, entries }: {
  date: string; select: (date: string) => void; entries: Entry[]
}) {
  const [month, setMonth] = useState(false)
  const start = month ? monday(date.slice(0, 8) + '01') : monday(date)
  const weeks = [start]
  if (month) {
    while (shift(weeks[weeks.length - 1], 7).slice(0, 7) === date.slice(0, 7)) {
      weeks.push(shift(weeks[weeks.length - 1], 7))
    }
  }
  const today = ymd()
  const dates = new Map<string, Entry[]>()
  for (const entry of entries) {
    const group = dates.get(entry.date) ?? []
    group.push(entry)
    dates.set(entry.date, group)
  }

  return <View style={[styles.rule, { paddingBottom: 14, gap: 5 }]}>
    <View style={styles.spread}>
      <Tap label={month ? 'Show week' : 'Show month'} onPress={() => setMonth(!month)}
        style={{ ...styles.row, minHeight: 44, gap: 7 }}>
        <Text style={styles.strong}>{dateText(date, { month: 'long', year: 'numeric' })}</Text>
        <Icon name={month ? 'chevron-up' : 'chevron-down'} size={17} />
      </Tap>
      <View style={{ ...styles.row, gap: 0, marginRight: -8 }}>
        {[ -1, 1 ].map(n => <Tap key={n} label={(n < 0 ? 'Previous ' : 'Next ') + (month ? 'month' : 'week')}
          style={styles.touch} onPress={() => select(month ? monthChange(date, n) : shift(date, n * 7))}>
          <Icon name={n < 0 ? 'chevron-left' : 'chevron-right'} size={21} />
        </Tap>)}
      </View>
    </View>
    <View style={[styles.row, {gap: 4}]}>
      {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((letter, i) =>
        <Text key={i} style={[styles.label, styles.grow, { textAlign: 'center' }]}>{letter}</Text>)}
    </View>
    {weeks.map(week => <View style={[styles.row, {gap: 4}]} key={week}>
      {Array.from({ length: 7 }, (_, i) => {
        const value = shift(week, i)
        const selected = date === value
        const group = dates.get(value) ?? []
        const dim = month && value.slice(0,7) !== date.slice(0,7)
        return <Tap key={value} onPress={() => select(value)} selected={selected}
          label={dateText(value) + (group.length ? ', ' + group.length + ' scheduled' : '')}
          style={{ ...styles.grow, alignItems: 'center', justifyContent: 'center', gap: 4,
            minHeight: 50, borderRadius: 11, backgroundColor: selected ? colors.ink : 'transparent',
            borderWidth: 1, borderColor: !selected && value === today ? colors.ink : 'transparent' }}>
          <Text style={{ fontFamily: fonts.body, fontWeight: '600', fontSize: 17,
            color: selected ? colors.bg : dim ? colors.muted : colors.ink }}>{Number(value.slice(-2))}</Text>
          <View style={{ ...styles.row, gap: 3, height: 5 }}>
            {group.slice(0, 3).map(({ session }, j) =>
              <View key={j} style={{ width: 5, height: 5, borderRadius: 3,
                backgroundColor: session?.status === 'completed' || session?.status === 'in_progress'
                  ? colors.accent : selected ? colors.bg : colors.muted }} />)}
          </View>
        </Tap>
      })}
    </View>)}
  </View>
}
