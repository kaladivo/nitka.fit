import type { ReactNode } from 'react'
import { Alert, Linking, Platform, Pressable } from 'react-native'

export default function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return Platform.OS === 'web'
    ? <a href={href} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none' }}>{children}</a>
    : <Pressable accessibilityRole="link" onPress={() => Linking.openURL(href).catch(() => Alert.alert('Couldn’t open link'))}
      style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
      {children}
    </Pressable>
}
