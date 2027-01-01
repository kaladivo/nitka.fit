import type { ReactNode } from 'react'
import { Text, View } from 'react-native'
import type { Exercise } from '../../shared/types'
import { clock } from './live/model'
import { colors, Icon, styles as s } from './ui'

export function ExerciseGroup<T extends Exercise>({ exercises, active, interactive, children }: {
  exercises: T[]; active?: T; interactive?: boolean; children: (exercise: T, showRest: boolean) => ReactNode
}) {
  const last = exercises[exercises.length - 1]
  const rest = last.restSec ?? 90
  const variableRest = exercises.some(e => e.sets > last.sets)
  return <View style={[s.rule, { gap: 4, paddingBottom: 10 }, { paddingTop: interactive ? 12 : 8 }]}>
    <View style={s.spread}>
      <Text style={[s.label, { flexShrink: 1 }]}>Superset {last.superset}</Text>
      {!variableRest && <Text style={s.detail}>{rest ? clock(rest) + ' rest after round' : 'No rest'}</Text>}
    </View>
    <View>
      {exercises.map((exercise, index) => <LinkedExercise key={index} index={index} count={exercises.length} active={active === exercise}>
        {children(exercise, variableRest)}
      </LinkedExercise>)}
      {interactive && <View pointerEvents="none" style={{ position: 'absolute', right: 0, top: 0, bottom: 0, justifyContent: 'center' }}>
        <Icon name="chevron-right" size={18} color={colors.muted} />
      </View>}
    </View>
  </View>
}

export function LinkedExercise({ index, count, active, children }: {
  index: number; count: number; active?: boolean; children: ReactNode
}) {
  return <View style={{ paddingLeft: 21 }}>
    <View style={{ position: 'absolute', left: 5, width: 2, backgroundColor: colors.muted,
      top: index === 0 ? 18 : 0, ...(index === count - 1 ? { height: 18 } : { bottom: 0 }) }} />
    <View style={{ position: 'absolute', left: 0, top: 12, width: 12, height: 12, borderRadius: 6, borderWidth: 2,
      backgroundColor: active ? colors.accent : colors.bg, borderColor: active ? colors.accent : colors.muted }} />
    {children}
  </View>
}
