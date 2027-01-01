import { Text, View } from 'react-native'
import { colors, styles as s, Tap } from '../ui'

const choices = [0, 1, 2, 3, 4, 5]

export function Effort({ value, change }: { value?: number; change: (rir?: number) => void }) {
  return <View style={{ flexDirection: 'row', gap: 6 }}>
    {choices.map(rir => {
      const selected = value != null && Math.min(value, 5) === rir
      const text = rir === 5 ? '5+' : String(rir)
      return <Tap key={rir} label={text + (rir === 1 ? ' rep left' : ' reps left')} selected={selected}
        onPress={() => change(selected ? undefined : rir)}
        style={{ ...s.grow, height: 44, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center',
          borderColor: selected ? colors.ink : colors.line, backgroundColor: selected ? colors.ink : 'transparent' }}>
        <Text style={[s.strong, { color: selected ? colors.bg : colors.ink, fontVariant: ['tabular-nums'] }]}>{text}</Text>
      </Tap>
    })}
  </View>
}
