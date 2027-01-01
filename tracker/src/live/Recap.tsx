import { Text, View } from 'react-native'
import type { FitnessRecord, Session } from '../../../shared/types'
import { exerciseHistory } from '../exercises/library'
import { setText } from '../record'
import { colors, Icon, styles as s } from '../ui'
import { clock, previousSets } from './model'
import { change, isBest, movements, topSet } from './records'

export function Recap({ session, record, elapsed }: { session: Session; record: FitnessRecord; elapsed: number }) {
  const logged = movements(session)
  if (!logged.length) return null
  const sets = logged.reduce((sum, movement) => sum + movement.sets.length, 0)
  const total = (value: string, label: string) => <View style={s.grow}>
    <Text style={[s.title, { fontVariant: ['tabular-nums'] }]}>{value}</Text>
    <Text style={s.label}>{label}</Text>
  </View>
  return <View style={{ gap: 12 }}>
    <View style={s.row}>{total(String(sets), sets === 1 ? 'Set' : 'Sets')}{total(clock(elapsed), 'Time')}</View>
    <View>{logged.map((movement, index) => {
      const top = topSet(movement.sets)!
      const before = topSet(previousSets(record.sessions, movement))
      const best = isBest(top, exerciseHistory(record.sessions, movement).flatMap(past => past.sets))
      const compared = before && change(top, before)
      return <View key={index} style={[s.spread, s.rule, { minHeight: 56 }]}>
        <View style={s.grow}>
          <Text style={s.strong}>{movement.name}</Text>
          <Text style={s.detail}>{movement.sets.length > 1 ? 'Top set · ' : ''}{setText(top)}</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          {best && <View style={[s.row, { gap: 4 }]}>
            <Icon name="award" size={15} color={colors.warning} /><Text style={[s.strong, { fontSize: 15, color: colors.warning }]}>New best</Text>
          </View>}
          {!!compared && <Text style={s.detail}>{compared}</Text>}
        </View>
      </View>
    })}</View>
  </View>
}
