import { Text, View } from 'react-native'
import { colors, styles } from './ui'

export default function DateField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <View style={{ gap: 6 }}>
    <Text style={styles.label}>Date</Text>
    <input aria-label="Date" type="date" value={value} onChange={event => onChange(event.currentTarget.value)}
      style={{ font: '16px Inter', color: colors.ink, backgroundColor: colors.paper, minHeight: 49, minWidth: 0,
        boxSizing: 'border-box', width: '100%', padding: '10px 12px', borderRadius: 9, border: '1px solid ' + colors.line }} />
  </View>
}
