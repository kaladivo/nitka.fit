import { useEffect, useState } from 'react'
import { AppState, Platform, ScrollView, Text, useWindowDimensions, View } from 'react-native'
import type { ProfileStore } from '../../shared/types'
import { copyText } from './platform'
import { confirmSecret, offerPasswordSave, passwordManager } from './password'
import { Action, colors, Field, fonts, Icon, Mark, Page, styles, Tap, useDesktop } from './ui'

function Scale({ filled }: { filled: boolean }) {
  return <View aria-hidden style={{ ...styles.spread, ...styles.grow, gap: 0 }}>
    {Array.from({ length: 11 }, (_, i) => <View key={i} style={{
      width: 1.5, height: i % 5 ? 10 : 22,
      backgroundColor: filled ? colors.accent : i % 5 ? colors.line : colors.muted,
    }} />)}
  </View>
}

function Gauge({ size }: { size: number }) {
  return <View style={styles.row} aria-hidden>
    <Scale filled />
    <Mark size={size} />
    <Scale filled={false} />
  </View>
}

function Entry({ back, busy, children }: { back?: () => void; busy: boolean; children: React.ReactNode }) {
  const desktop = useDesktop()
  const { width, height } = useWindowDimensions()
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[
    styles.page, desktop && styles.desktopPage, desktop && { maxWidth: 1220 },
  ]}>
    <View style={[styles.spread, desktop && { ...styles.rule, paddingBottom: 22 }]}>
      {back ? <Tap label="Back" onPress={back} disabled={busy} style={{ ...styles.touch, ...styles.row, marginLeft: desktop ? 0 : -9 }}>
        <Icon name="arrow-left" size={23} />
        {desktop && <Text style={styles.strong}>Back</Text>}
      </Tap> : <Text style={{ ...styles.strong, fontSize: desktop ? 32 : 26, lineHeight: desktop ? 44 : 32, fontWeight: '700', letterSpacing: -1 }}>Nitka</Text>}
      <Text style={styles.label}>{back ? 'Nitka' : 'Fitness tracker'}</Text>
    </View>
    <View style={[{ flexGrow: 1 }, desktop && { ...styles.row, gap: 56, paddingVertical: 28 }]}>
      <View style={[{ flexGrow: 1, gap: 20 }, desktop && { ...styles.grow, gap: 28 }]}>
        {children}
      </View>
      {desktop && <View style={styles.grow}>
        <Gauge size={Math.min(380, width * 0.28, Math.max(240, height * 0.51))} />
      </View>}
    </View>
  </ScrollView>
}

export function Welcome({ create, login, busy }: {
  create: () => void; login: () => void; busy: boolean
}) {
  const desktop = useDesktop()
  const { width, height } = useWindowDimensions()
  const size = desktop ? (Math.min(width, 1220) - 136) / 11.6
    : Math.min(80, (width - 44) / 5.8, Math.max(42, height * 0.1))
  return <Entry busy={busy}>
    <View style={{ flexGrow: 1, justifyContent: 'center', gap: 22 }}>
      {!desktop && <Gauge size={size * 2.8} />}
      <Text accessibilityRole="header" style={{ ...styles.title, fontSize: size, lineHeight: size * 0.96, textAlign: desktop ? 'left' : 'center' }}>
        Your training,{'\n'}in one place.
      </Text>
      <Text style={[styles.body, { color: colors.muted }, desktop
        ? { fontSize: 19, lineHeight: 28, maxWidth: 380 }
        : { textAlign: 'center', alignSelf: 'center', maxWidth: 300 }]}>
        Plan your week and log each session, even when you’re offline.
      </Text>
    </View>
    <View style={[{ gap: 10 }, desktop && { flexDirection: 'row', maxWidth: 388 }]}>
      <View style={desktop && { flex: 1.65 }}>
        <Action title="Create account" onPress={create} disabled={busy} />
      </View>
      <View style={desktop && styles.grow}>
        <Action title="Log in" onPress={login} tone="outline" disabled={busy} />
      </View>
    </View>
  </Entry>
}

const inputStyle = {
  font: '16px Inter', color: colors.ink, backgroundColor: colors.paper, minWidth: 0,
  boxSizing: 'border-box', minHeight: 52, padding: '10px 12px', borderRadius: 9, border: '1px solid ' + colors.line,
} as const
const submitStyle = {
  font: '600 17px Inter', color: colors.ink, border: 0, borderRadius: 13,
  minHeight: 57, cursor: 'pointer', backgroundColor: colors.accent,
}

export function RecoveryForm({ submit, busy, title }: {
  submit: (secret: string) => void; busy: boolean; title: string
}) {
  const [secret, setSecret] = useState('')
  const hint = <Text style={styles.detail}>You can also use your original 24-word recovery phrase.</Text>
  if (Platform.OS !== 'web') return <View style={{ gap: 14 }}>
    <Field label="Recovery secret" secureTextEntry autoComplete="current-password" autoCapitalize="none"
      autoCorrect={false} spellCheck={false} editable={!busy} value={secret} onChangeText={setSecret}
      returnKeyType="go" onSubmitEditing={() => submit(secret)} />
    {hint}
    <Action title={title} onPress={() => submit(secret)} disabled={busy} />
  </View>
  return <form method="post" autoComplete="on" style={{ display: 'grid', gap: 14 }} onSubmit={event => {
    event.preventDefault()
    const password = event.currentTarget.elements.namedItem('password')
    if (password instanceof HTMLInputElement) submit(password.value)
  }}>
    <input type="text" name="username" autoComplete="username" hidden />
    <label htmlFor="password" style={{ display: 'grid', gap: 6 }}>
      <Text style={styles.label}>Recovery secret</Text>
      <input id="password" name="password" type="password" autoComplete="current-password"
        autoCapitalize="none" autoCorrect="off" spellCheck={false} required readOnly={busy}
        style={inputStyle}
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
    <button type="submit" disabled={busy} style={{ ...submitStyle, opacity: busy ? 0.45 : 1 }}>
      {title}
    </button>
  </form>
}

export function Login({ submit, back, handoff }: { handoff?: React.ReactNode; submit: (secret: string) => Promise<void>; back: () => void }) {
  const desktop = useDesktop()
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
  return <Entry busy={busy} back={back}>
    <View style={[{ gap: 20 }, desktop && { maxWidth: 420 }]}>
      <Text accessibilityRole="header" style={[styles.title, desktop && { fontSize: 82, lineHeight: 82 }]}>Log in</Text>
      <Text style={styles.body}>Use your password manager or copy your secret from Settings on another device.</Text>
      {handoff}
      <RecoveryForm busy={busy} submit={login} title={busy ? 'Logging in…' : 'Log in'} />
      {!!error && <Text style={styles.hint} accessibilityRole="alert">{error}</Text>}
    </View>
  </Entry>
}

function SavePasswordForm({ store, submitted }: { store: ProfileStore; submitted: () => void }) {
  return <form method="dialog" autoComplete="on" style={{ display: 'grid', gap: 12 }} onSubmit={event => {
    event.preventDefault()
    const password = event.currentTarget.elements.namedItem('password')
    if (!(password instanceof HTMLInputElement)) return
    if (!confirmSecret(password, store.recoverySecret)) return password.reportValidity()
    submitted()
  }}>
    <label style={{ display: 'grid', gap: 6 }}>
      <Text style={styles.label}>Account ID (username)</Text>
      <input name="username" type="text" autoComplete="username" readOnly value={store.accountId} style={inputStyle} />
    </label>
    <label htmlFor="password" style={{ display: 'grid', gap: 6 }}>
      <Text style={styles.label}>Confirm recovery secret</Text>
      <input id="password" name="password" type="password" autoComplete="current-password" required
        autoCapitalize="none" autoCorrect="off" spellCheck={false} style={inputStyle}
        onInput={event => confirmSecret(event.currentTarget, store.recoverySecret)} />
    </label>
    <button type="submit" style={submitStyle}>Save to password manager</button>
  </form>
}

export function AccessPage({ title, label, back, guidance, detail, children }: {
  title: string; label?: string; back: () => void; guidance: React.ReactNode; detail: string; children: React.ReactNode
}) {
  const desktop = useDesktop()
  const note = <Text style={styles.detail}>{detail}</Text>
  return <Page title={title} label={label} onBack={back} desktopWidth={1040}>
    <View style={[{ gap: 20 }, desktop && { ...styles.columns, alignItems: 'stretch', gap: 52, paddingTop: 16 }]}>
      <View style={[{ gap: 20 }, desktop && styles.grow]}>
        {guidance}
        {desktop && note}
      </View>
      <View style={desktop && { ...styles.grow, borderLeftWidth: 1, borderLeftColor: colors.line, paddingLeft: 52 }}>
        {children}
      </View>
      {!desktop && note}
    </View>
  </Page>
}

export function Backup({ store, done }: { store: ProfileStore; done: () => void }) {
  const [visible, setVisible] = useState(false)
  const [message, setMessage] = useState('')
  const web = Platform.OS === 'web'
  const [mode, setMode] = useState<'direct' | 'manual' | 'form' | 'saving' | 'requested' | 'submitted'>(() => web ? passwordManager().mode : 'manual')
  const requested = mode === 'requested' || mode === 'submitted'
  const site = web ? window.location.origin : 'https://app.nitka.fit'
  useEffect(() => {
    // Signal a same-page submission after the password form has left the DOM.
    if (mode === 'submitted') window.history.replaceState(window.history.state, '')
  }, [mode])
  useEffect(() => {
    const listener = AppState.addEventListener('change', state => {
      if (state !== 'active') setVisible(false)
    })
    const hide = () => setVisible(false)
    if (Platform.OS === 'web') window.addEventListener('pagehide', hide)
    return () => {
      listener.remove()
      if (Platform.OS === 'web') window.removeEventListener('pagehide', hide)
    }
  }, [])
  function changeMode(next: 'saving' | 'submitted' | 'form') {
    setVisible(false)
    setMessage('')
    setMode(next)
  }
  async function save() {
    changeMode('saving')
    setMode(await offerPasswordSave(store) ? 'requested' : 'form')
  }
  async function copy(field: 'accountId' | 'recoverySecret') {
    try {
      await copyText(store[field])
      setMessage(field === 'accountId' ? 'Account ID copied.' : 'Secret copied.')
    } catch {
      setMessage(field === 'accountId' ? 'Select the account ID to copy it.' : 'Reveal the secret and select it to copy.')
    }
  }
  return <AccessPage title="Recovery secret" back={done}
    guidance={<Text style={styles.body}>Your recovery secret is your only way to log in on a new device. Nitka can’t reset it.</Text>}
    detail="Anyone with this secret can read and change your training record. Never share it, even with an assistant.">
    <View style={{ gap: 12 }}>
      <Text style={styles.strong} accessibilityLiveRegion="polite">
        {requested ? 'Check your password manager for Nitka.' : 'Keep it in your password manager.'}
      </Text>
      {(mode === 'direct' || mode === 'saving') && <Action title={mode === 'saving' ? 'Requesting save…' : 'Save to password manager'} onPress={save} disabled={mode === 'saving'} />}
      {requested && <Action title="No prompt? Try the save form" tone="outline" onPress={() => changeMode('form')} />}
      {mode === 'form' && <Text style={styles.detail}>Copy your secret and paste it below. Your browser may offer to save it when you confirm.</Text>}
      <Action title="Copy secret" icon="copy" tone="outline" onPress={() => copy('recoverySecret')} />
      {!!message && <Text style={styles.detail} accessibilityLiveRegion="polite">{message}</Text>}
      {mode === 'form' && <SavePasswordForm store={store} submitted={() => changeMode('submitted')} />}
      <Text selectable style={styles.detail}>
        To save manually, add a login for {site}. Use your account ID as the username and your recovery secret as the password.
      </Text>
      {mode !== 'form' && <Text selectable style={{ ...styles.body, fontFamily: fonts.mono }}>{store.accountId}</Text>}
      <Action title="Copy account ID" icon="copy" tone="outline" onPress={() => copy('accountId')} />
      <Action title={visible ? 'Hide secret' : 'Reveal secret'} icon={visible ? 'eye-off' : 'eye'} tone="outline"
        onPress={() => setVisible(!visible)} />
      {visible && <Text selectable style={{ ...styles.body, fontFamily: fonts.mono }}>{store.recoverySecret}</Text>}
      {!web && <Action title="Done" onPress={done} />}
    </View>
  </AccessPage>
}
