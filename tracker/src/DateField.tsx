import { Platform, Text, View } from 'react-native'
import { colors, Field, styles } from './ui'

export default function DateField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  if (Platform.OS !== 'web') return <Field label="Date" value={value} onChangeText={onChange} placeholder="YYYY-MM-DD" />
  return <View style={{ gap: 6 }}>
    <Text style={{ ...styles.detail, fontWeight: '500', color: colors.ink }}>Date</Text>
    <input aria-label="Date" type="date" value={value} onChange={event => onChange(event.currentTarget.value)}
      style={{ font: '16px Inter', color: colors.ink, backgroundColor: colors.paper, minHeight: 49, minWidth: 0,
        boxSizing: 'border-box', width: '100%', padding: '10px 12px', borderRadius: 9, border: '1px solid ' + colors.line }} />
  </View>
}
