import { SafeAreaView } from 'react-native-safe-area-context'
import createIconSet from '@expo/vector-icons/createIconSet'
import glyphs from '@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Feather.json'
import type { ComponentProps, ReactNode } from 'react'
import {
  Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View,
  type TextInputProps, type ViewStyle,
} from 'react-native'

export const colors = {
  bg: '#F3F3EF',
  ink: '#191B1B',
  muted: '#62655F',
  line: '#CBCEC8',
  accent: '#FF4D23',
  paper: '#FFFFFF',
  warning: '#9E290A',
}
export const fonts = { display: 'Barlow Condensed', body: 'Inter', mono: 'DM Mono' }
export function useDesktop() {
  return useWindowDimensions().width >= 960
}

export const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  spread: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  grow: { flex: 1, minWidth: 0 },
  rule: { borderBottomColor: colors.line, borderBottomWidth: 1 },
  body: { fontFamily: fonts.body, color: colors.ink, fontSize: 16, lineHeight: 23 },
  strong: { fontFamily: fonts.body, color: colors.ink, fontSize: 16, lineHeight: 22, fontWeight: '600', letterSpacing: -0.3 },
  detail: { fontFamily: fonts.body, color: colors.muted, fontSize: 14, lineHeight: 21 },
  label: { fontFamily: fonts.mono, color: colors.muted, fontSize: 12, lineHeight: 18, textTransform: 'uppercase', letterSpacing: 0.7 },
  hint: { fontFamily: fonts.body, color: colors.warning, fontSize: 14, lineHeight: 21 },
  title: { fontFamily: fonts.display, fontWeight: '700', fontSize: 46, lineHeight: 48, textTransform: 'uppercase', color: colors.ink, letterSpacing: -0.6 },
  heading: { fontFamily: fonts.display, fontWeight: '600', fontSize: 30, lineHeight: 32, textTransform: 'uppercase', color: colors.ink },
  page: { paddingHorizontal: 22, paddingTop: 20, paddingBottom: 28, gap: 20, flexGrow: 1 },
  desktopPage: { width: '100%', maxWidth: 1340, alignSelf: 'center', paddingHorizontal: 40, paddingTop: 36, paddingBottom: 40, gap: 32 },
  desktopTitle: { fontSize: 60, lineHeight: 62, letterSpacing: -1 },
  columns: { flexDirection: 'row', gap: 40, alignItems: 'flex-start' },
  aside: { width: '32%', minWidth: 265, maxWidth: 350, gap: 30 },
  touch: { minHeight: 44, minWidth: 40, alignItems: 'center', justifyContent: 'center' },
  field: { minHeight: 49, paddingHorizontal: 13, paddingVertical: 11, backgroundColor: colors.paper, borderColor: colors.line, borderRadius: 9, borderWidth: 1, fontFamily: fonts.body, fontSize: 16, color: colors.ink, lineHeight: 23 },
})

const Feather = createIconSet(glyphs, 'feather', require('./Feather.ttf'))
export type IconName = ComponentProps<typeof Feather>['name']
export function Icon({ name, size = 21, color = colors.ink }: { name: IconName; size?: number; color?: string }) {
  return <Feather aria-hidden name={name} size={size} color={color} />
}
export function Mark({ size = 56 }: { size?: number }) {
  return <Image source={require('../../assets/brand/split-app.webp')} resizeMode="contain" style={{ width: size, height: size }} />
}
export function Tap({ children, label, onPress, style, disabled, selected, current, expanded }: {
  children: ReactNode; label?: string; onPress: () => void; style?: ViewStyle
  disabled?: boolean; selected?: boolean; current?: boolean; expanded?: boolean
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label}
    accessibilityState={{ disabled, selected }} aria-current={current ? 'page' : undefined} aria-pressed={selected} aria-expanded={expanded}
    disabled={disabled} onPress={onPress}
    style={({ pressed }) => [style, { opacity: disabled ? 0.45 : pressed ? 0.6 : 1 }]}>
    {children}
  </Pressable>
}
export function Action({ title, icon, onPress, tone = 'accent', disabled }: {
  title: string; icon?: IconName; onPress: () => void; tone?: 'accent' | 'dark' | 'outline' | 'danger'; disabled?: boolean
}) {
  const color = tone === 'dark' || tone === 'danger' ? colors.bg : colors.ink
  return <Tap label={title} onPress={onPress} disabled={disabled}
    style={{ ...styles.row, minHeight: 57, paddingVertical: 13, paddingHorizontal: 16, borderRadius: 13, justifyContent: 'center',
      backgroundColor: { danger: colors.warning, dark: colors.ink, accent: colors.accent, outline: 'transparent' }[tone],
      borderColor: colors.line, borderWidth: tone === 'outline' ? 1 : 0 }}>
    {icon && <Icon name={icon} color={color} size={20} />}
    <Text style={[styles.strong, { color, fontSize: 17, flexShrink: 1, textAlign: 'center' }]}>{title}</Text>
  </Tap>
}
export function Row({ icon, title, detail, onPress, trailing, selected, completed, expanded, disabled }: {
  icon?: IconName; title: string; detail?: string; onPress: () => void; trailing?: string
  selected?: boolean; completed?: boolean; expanded?: boolean; disabled?: boolean
}) {
  const chevron = expanded === undefined ? 'chevron-right' : expanded ? 'chevron-up' : 'chevron-down'
  return <Tap onPress={onPress} label={completed ? title + ', completed' : title} selected={selected} expanded={expanded} disabled={disabled}
    style={{ ...styles.row, ...styles.rule, minHeight: 60, paddingVertical: 14 }}>
    {icon && <Icon name={icon} size={20} />}
    <View style={styles.grow}>
      <Text style={[styles.strong, completed && !selected && { color: colors.muted }]}>{title}</Text>
      {!!detail && <Text style={styles.detail}>{detail}</Text>}
    </View>
    {completed && <Icon name="check-circle" size={17} />}
    {!!trailing && <Text style={styles.label}>{trailing}</Text>}
    <Icon name={chevron} size={18} color={colors.muted} />
  </Tap>
}
export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return <View style={{ gap: 6 }}>
    <Text style={styles.label}>{label}</Text>
    <TextInput accessibilityLabel={label} placeholderTextColor={colors.muted}
      {...props} style={[styles.field, props.multiline && { minHeight: 105, textAlignVertical: 'top' },
        props.style]} />
  </View>
}
export function Page({ onBack, title, label, action, children, footer, desktopWidth = 740 }: {
  onBack?: () => void; title: string; label?: string; action?: ReactNode; children: ReactNode; footer?: ReactNode; desktopWidth?: number
}) {
  const desktop = useDesktop()
  return <View style={styles.grow}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.page, desktop && styles.desktopPage,
      desktop && { maxWidth: desktopWidth }]}>
      <View style={{ gap: 12 }}>
        <View style={styles.spread}>
          <Tap label="Back" disabled={!onBack} onPress={() => onBack?.()} style={{...styles.touch, ...styles.row, gap: 6, marginLeft: desktop ? 0 : -9}}>
            <Icon name="arrow-left" size={23} />
            {desktop && <Text style={styles.strong}>Back</Text>}
          </Tap>
          {action ?? <Text style={[styles.label, { flexShrink: 1, textAlign: 'right' }]}>{label ?? 'Nitka'}</Text>}
        </View>
        <Text accessibilityRole="header" style={[styles.title, desktop && styles.desktopTitle]}>{title}</Text>
      </View>
      {children}
      {desktop && !!footer && <View style={{ width: '100%', maxWidth: 340, alignSelf: 'flex-end', gap: 8 }}>
        {footer}
      </View>}
    </ScrollView>
    {!desktop && !!footer && <View style={{ borderTopColor: colors.line, borderTopWidth: 1,
      paddingHorizontal: 22, paddingVertical: 15, gap: 8 }}>
      {footer}
    </View>}
  </View>
}

export function Dialog({ label, close, children }: { label: string; close: () => void; children: ReactNode }) {
  const content = <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 10 }}>{children}</View>
  return <Modal transparent accessibilityLabel={label} onRequestClose={close}>
    <View style={{ flex: 1, backgroundColor: 'rgba(14,17,15,.5)' }}>
      {Platform.OS === 'ios' ? <SafeAreaView style={styles.grow}>
        <KeyboardAvoidingView behavior="padding" style={styles.grow}>{content}</KeyboardAvoidingView>
      </SafeAreaView> : content}
    </View>
  </Modal>
}

export function Sheet({ label, title, close, children, footer }: {
  label: string; title: string; close: () => void; children: ReactNode; footer?: ReactNode
}) {
  const desktop = useDesktop()
  return <Modal transparent animationType="fade" accessibilityLabel={title} onRequestClose={close}>
    <View style={{ flex: 1, backgroundColor: 'rgba(14,17,15,.5)', justifyContent: desktop ? 'center' : 'flex-end' }}>
      <Pressable accessible={false} aria-hidden onPress={close} style={StyleSheet.absoluteFill} />
      <View style={{ maxHeight: '90%', width: '100%', maxWidth: desktop ? 440 : 580, alignSelf: 'center', backgroundColor: colors.bg,
        borderRadius: 20, borderBottomLeftRadius: desktop ? 20 : 0, borderBottomRightRadius: desktop ? 20 : 0 }}>
        <SafeAreaView edges={desktop ? [] : ['bottom']}>
          <View style={[styles.spread, { paddingHorizontal: 22, paddingTop: 16, paddingBottom: 6 }]}>
            <View style={styles.grow}>
              <Text style={styles.label}>{label}</Text>
              <Text accessibilityRole="header" numberOfLines={2} style={styles.heading}>{title}</Text>
            </View>
            <Tap label="Close" onPress={close} style={{ ...styles.touch, marginRight: -8 }}><Icon name="x" /></Tap>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }}
            contentContainerStyle={{ paddingHorizontal: 22, paddingTop: 6, paddingBottom: 18, gap: 14 }}>
            {children}
          </ScrollView>
          {footer && <View style={{ paddingHorizontal: 22, paddingBottom: 14 }}>{footer}</View>}
        </SafeAreaView>
      </View>
    </View>
  </Modal>
}

export function Segments<T extends string>({ options, value, change }: {
  options: readonly (readonly [T, string])[]; value: T; change: (value: T) => void
}) {
  return <View style={{ flexDirection: 'row', gap: 6 }}>{options.map(([key, title]) => {
    const selected = key === value
    return <Tap key={key} label={title} selected={selected} onPress={() => { if (!selected) change(key) }} style={{ ...styles.grow, ...styles.touch,
      borderWidth: 1, borderRadius: 10, borderColor: selected ? colors.ink : colors.line, backgroundColor: selected ? colors.ink : 'transparent' }}>
      <Text style={[styles.strong, { fontSize: 15, color: selected ? colors.bg : colors.ink }]}>{title}</Text>
    </Tap>
  })}</View>
}
