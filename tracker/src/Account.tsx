import { useEffect, useState } from 'react'
import { AppState, Platform, ScrollView, Text, useWindowDimensions, View } from 'react-native'
import type { ProfileStore } from '../../shared/types'
import { Action, colors, Field, fonts, Icon, Mark, Page, styles, Tap } from './ui'

function Scale({ filled }: { filled: boolean }) {
  return <View aria-hidden style={{ ...styles.spread, ...styles.grow, gap: 0 }}>
    {Array.from({ length: 11 }, (_, i) => <View key={i} style={{
      width: 1.5, height: i % 5 ? 10 : 22,
      backgroundColor: filled ? colors.accent : i % 5 ? colors.line : colors.muted,
    }} />)}
  </View>
}

export function Welcome({ create, login, busy, error }: {
  create: () => void; login: () => void; busy: boolean; error?: string
}) {
  const { width, height } = useWindowDimensions()
  const size = Math.min(80, (width - 44) / 5.8, Math.max(42, height * 0.1))
  return <ScrollView contentContainerStyle={styles.page}>
    <View style={styles.spread}>
      <Text style={{ ...styles.strong, fontSize: 26, lineHeight: 32, fontWeight: '700', letterSpacing: -1 }}>Nitka</Text>
      <Text style={styles.label}>Fitness tracker</Text>
    </View>
    <View style={{ flexGrow: 1, justifyContent: 'center', gap: 22 }}>
      <View style={styles.row}>
        <Scale filled />
        <Mark size={size * 2.8} />
        <Scale filled={false} />
      </View>
      <Text accessibilityRole="header" style={{ ...styles.title, fontSize: size, lineHeight: size * 0.96, textAlign: 'center' }}>
        Your training,{'\n'}in one place.
      </Text>
      <Text style={{ ...styles.body, color: colors.muted, textAlign: 'center', alignSelf: 'center', maxWidth: 300 }}>
        Plan your week and log each session, even when you’re offline.
      </Text>
    </View>
    <View style={{ gap: 10 }}>
      {!!error && <Text style={styles.hint} accessibilityRole="alert">{error}</Text>}
      <Action title={busy ? 'Creating account…' : 'Create account'} onPress={create} disabled={busy} />
      <Action title="Log in" onPress={login} tone="outline" disabled={busy} />
    </View>
  </ScrollView>
}

function LoginForm({ login, busy }: { login: (secret: string) => void; busy: boolean }) {
  const [secret, setSecret] = useState('')
  const title = busy ? 'Logging in…' : 'Log in'
  const hint = <Text style={styles.detail}>You can also use your original 24-word recovery phrase.</Text>
  if (Platform.OS !== 'web') return <View style={{ gap: 14 }}>
    <Field label="Recovery secret" secureTextEntry autoComplete="password" autoCapitalize="none"
      autoCorrect={false} spellCheck={false} editable={!busy} value={secret} onChangeText={setSecret}
      returnKeyType="go" onSubmitEditing={() => login(secret)} />
    {hint}
    <Action title={title} onPress={() => login(secret)} disabled={busy} />
  </View>
  return <form method="post" autoComplete="on" style={{ display: 'grid', gap: 14 }} onSubmit={event => {
    event.preventDefault()
    const password = event.currentTarget.elements.namedItem('password')
    if (password instanceof HTMLInputElement) login(password.value)
  }}>
    <input type="text" name="username" autoComplete="username" hidden />
    <label htmlFor="password" style={{ display: 'grid', gap: 6 }}>
      <Text style={styles.label}>Recovery secret</Text>
      <input id="password" name="password" type="password" autoComplete="current-password"
        autoCapitalize="none" autoCorrect="off" spellCheck={false} required readOnly={busy}
        style={{ font: '16px Inter', color: colors.ink, backgroundColor: colors.paper, minWidth: 0,
          minHeight: 52, padding: '10px 12px', borderRadius: 9, border: '1px solid ' + colors.line }}
        onPaste={event => {
          const text = event.clipboardData.getData('text')
          if (!busy && /[\r\n]/.test(text)) {
            event.preventDefault()
            const input = event.currentTarget
            input.setRangeText(text.trim().replace(/\s+/g, ' '), input.selectionStart ?? 0, input.selectionEnd ?? 0, 'end')
          }
        }} />
    </label>
    {hint}
    <button type="submit" disabled={busy} style={{ font: '600 17px Inter', color: colors.ink, border: 0,
      borderRadius: 13, minHeight: 57, cursor: 'pointer', backgroundColor: colors.accent, opacity: busy ? 0.45 : 1 }}>
      {title}
    </button>
  </form>
}

export function Login({ submit, back }: { submit: (secret: string) => Promise<void>; back: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function login(secret: string) {
    if (busy) return
    if (!secret.trim()) return setError('Enter your recovery secret.')
    setBusy(true)
    setError('')
    try {
      await submit(secret.trim())
    } catch (e) {
      setBusy(false)
      setError(e instanceof Error ? e.message : 'Couldn’t log in. Check your recovery secret and try again.')
    }
  }
  return <Page title="Log in" onBack={busy ? undefined : back}>
    <Text style={styles.body}>Use your password manager or copy your secret from Settings on another device.</Text>
    <LoginForm busy={busy} login={login} />
    {!!error && <Text style={styles.hint} accessibilityRole="alert">{error}</Text>}
  </Page>
}

type PasswordConstructor = new (data: { id: string; password: string; name: string }) => Credential

export function Backup({ store, done, initial }: { store: ProfileStore; done: () => void; initial: boolean }) {
  const [visible, setVisible] = useState(false)
  const [message, setMessage] = useState('')
  const Password = Platform.OS === 'web' && window.isSecureContext && typeof navigator.credentials?.store === 'function'
    ? (window as Window & { PasswordCredential?: PasswordConstructor }).PasswordCredential : undefined
  useEffect(() => {
    const listener = AppState.addEventListener('change', state => {
      if (state !== 'active') setVisible(false)
    })
    return () => listener?.remove()
  }, [])
  async function save() {
    if (!Password) return
    try {
      await navigator.credentials.store(new Password({ id: store.accountId, name: 'Nitka', password: store.recoverySecret }))
      setMessage('Check your password manager for Nitka. If it’s missing, copy the secret and save it manually.')
    } catch {
      setMessage('Couldn’t open your password manager. Copy the secret and save it manually.')
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(store.recoverySecret)
      setMessage('Copied. Paste it into your password manager as your Nitka password.')
    } catch {
      setMessage('Can’t access the clipboard. Reveal the secret and select it to copy.')
    }
  }
  return <ScrollView contentContainerStyle={styles.page}>
    <View style={styles.spread}>
      {initial ? <Mark size={44} /> : <Tap label="Back" onPress={done} style={{ ...styles.touch, marginLeft: -9 }}>
        <Icon name="arrow-left" size={23} />
      </Tap>}
      <Text style={styles.label}>{initial ? 'Account created' : 'Nitka'}</Text>
    </View>
    <Text accessibilityRole="header" style={styles.title}>{initial ? 'Save your secret' : 'Recovery secret'}</Text>
    <Text style={styles.body}>Your recovery secret is your only way to log in on a new device. Nitka can’t reset it.</Text>
    <View style={{ gap: 12 }}>
      <Text style={styles.strong}>Keep it in your password manager.</Text>
      {Password && <Action title="Save to password manager" onPress={save} />}
      {Platform.OS === 'web' && <Action title="Copy secret" icon="copy" tone={Password ? 'outline' : 'accent'} onPress={copy} />}
      <Action title={visible ? 'Hide secret' : 'Reveal secret'} icon={visible ? 'eye-off' : 'eye'} tone="outline"
        onPress={() => setVisible(!visible)} />
      {visible && <Text selectable style={{ ...styles.body, fontFamily: fonts.mono }}>{store.recoverySecret}</Text>}
      {!!message && <Text style={styles.detail} accessibilityLiveRegion="polite">{message}</Text>}
    </View>
    <Text style={styles.detail}>Anyone with this secret can read and change your training record. Never share it, even with an assistant.</Text>
    <View style={{ flexGrow: 1, justifyContent: 'flex-end' }}>
      <Action title={initial ? 'Continue' : 'Done'} tone="dark" onPress={done} />
    </View>
  </ScrollView>
}
