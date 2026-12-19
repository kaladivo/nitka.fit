import { astToNative, type MarkdownToJSX, type NativeOptions } from 'markdown-to-jsx/native'
import { Text, type TextProps } from 'react-native'
import { colors, fonts, styles } from './ui'

export function renderDocument(nodes: MarkdownToJSX.ASTNode[], options: NativeOptions) {
  return astToNative(nodes, {
    ...options,
    sanitizer: (url, tag) => {
      if (tag === 'img') return 'about:blank'
      return /^https?:\/\//i.test(url) || url === 'mailto:support@qplatby.cz' ? url : null
    },
    overrides: {
      a: ({ children, onPress, style }: TextProps) => <Text style={onPress && style} onPress={onPress}>{children}</Text>,
      img: ({ accessibilityLabel }: { accessibilityLabel?: string }) => <Text>{accessibilityLabel}</Text>,
    },
    styles: {
      text: styles.body, heading1: styles.heading, heading2: styles.heading,
      link: { color: colors.ink }, codeInline: { fontFamily: fonts.mono },
      codeBlock: { backgroundColor: colors.paper },
    },
  })
}
