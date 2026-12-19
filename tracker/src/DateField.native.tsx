import DateTimePicker from '@react-native-community/datetimepicker'
import { Text, View } from 'react-native'
import { day, ymd } from './record'
import { styles } from './ui'

export default function DateField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const date = day(value)
  return <View style={{ gap: 6, alignItems: 'flex-start' }}>
    <Text style={styles.label}>Date</Text>
    <DateTimePicker mode="date" value={Number.isNaN(date.getTime()) ? new Date() : date} themeVariant="light"
      onValueChange={(_, date) => onChange(ymd(date))} />
  </View>
}
