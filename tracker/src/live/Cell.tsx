import { Platform, StyleSheet, Text, TextInput, View, type TextStyle } from 'react-native'
import { colors, fonts, styles as s, Tap } from '../ui'
import { validField, type Field } from './entry'

const input = StyleSheet.create({
  box: { minHeight: 44, borderRadius: 9, borderWidth: 1, borderColor: colors.line, justifyContent: 'center' },
  text: { fontFamily: fonts.display, fontWeight: '600', fontSize: 25, lineHeight: 30, textAlign: 'center', fontVariant: ['tabular-nums'], color: colors.ink },
})

const names = { load: 'weight', reps: 'reps', time: 'time' }

// Native screens open Nitka's keypad. Browsers keep their own keyboard.
export function Cell({ row, field, text, focused, active, fresh, suffix, focus, change, blur }: {
  row: string; field: Field; text: string; focused: boolean; active: boolean; fresh?: boolean; suffix?: string
  focus: () => void; change: (text: string) => void; blur: () => void
}) {
  const label = row + ' ' + names[field]
  const box = [input.box, active && { backgroundColor: colors.paper }, focused && { borderColor: colors.ink, borderWidth: 2 },
    !validField(field, text) && { borderColor: colors.warning }]
  const style: TextStyle[] = [input.text, ...active || focused ? [] : [{ color: colors.muted }]]
  const unit = !!suffix && <Text style={[s.detail, { fontSize: 11, lineHeight: 13, textAlign: 'center', marginTop: -3, marginBottom: 2 }]}>{suffix}</Text>
  if (Platform.OS === 'web') return <View style={box}>
    <TextInput accessibilityLabel={label} inputMode={field === 'load' ? 'decimal' : 'numeric'} value={text} selectTextOnFocus
      onFocus={focus} onBlur={blur} onChangeText={change} placeholder="–" placeholderTextColor={colors.muted}
      style={[style, { width: '100%', minHeight: suffix ? 30 : 42, outlineWidth: 0 }]} />
    {unit}
  </View>
  return <Tap label={label + ', ' + (text || 'empty')} selected={focused} onPress={focus}>
    <View style={box}>
      <Text numberOfLines={1} adjustsFontSizeToFit style={[style, focused && fresh && !!text && { backgroundColor: colors.line, alignSelf: 'center', paddingHorizontal: 3 }]}>
        {text || '–'}
      </Text>
      {unit}
    </View>
  </Tap>
}
