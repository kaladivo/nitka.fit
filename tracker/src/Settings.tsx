import { useContext, useState } from 'react'
import { Linking, Platform, Pressable, ScrollView, Text, View } from 'react-native'
import type { FitnessRecord, ProfileStore } from '../../shared/types'
import { Action, colors, Icon, Page, Row, styles, useDesktop } from './ui'
import { feedback } from './platform'
import { Health, HealthSettings, healthStatus } from './AppleHealth'
import Reminders from './ReminderSettings'
import { WorkoutFeedback } from './live/FeedbackSettings'
import { download } from './export'

function Confirmation({ label, checked, change, disabled }: {
  label: string; checked: boolean; change: (checked: boolean) => void; disabled: boolean
}) {
  return Platform.OS === 'web' ? <label style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 44,
      cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.45 : 1 }}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={event => change(event.target.checked)}
        style={{ flexShrink: 0, width: 21, height: 21, margin: 0, accentColor: colors.ink }} />
      <Text style={[styles.strong, styles.grow]}>{label}</Text>
    </label> : <Pressable accessibilityRole="checkbox" accessibilityState={{ checked, disabled }}
      disabled={disabled} onPress={() => change(!checked)}
      style={({ pressed }) => [styles.row, { minHeight: 44, opacity: pressed || disabled ? 0.45 : 1 }]}>
      <Icon name={checked ? 'check-square' : 'square'} />
      <Text style={[styles.strong, styles.grow]}>{label}</Text>
    </Pressable>
}

export function DeleteAccount({ back, remove, deleted, account }: {
  back: () => void; remove: () => Promise<void>; deleted: boolean
  account?: { accountId: string; signedIn: boolean }
}) {
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit() {
    if ((!confirmed && !deleted) || busy) return
    setBusy(true)
    setError('')
    try {
      await remove()
    } catch (cause) {
      setError(cause instanceof Error && cause.message.trim() ? cause.message : 'Deletion incomplete. Please try again.')
    } finally {
      setBusy(false)
    }
  }
  return <Page title={deleted ? 'Finish deletion' : 'Delete account?'} label={account ? 'Nitka' : 'Settings'}
    onBack={busy || deleted ? undefined : back}>
    {account && <View style={{ gap: 5 }}>
      <Text style={styles.label}>{account.signedIn ? 'Signed in as' : 'Account ID'}</Text>
      <Text style={styles.strong} selectable>{account.accountId}</Text>
    </View>}
    <Text style={styles.body}>{deleted
      ? 'This account has been marked for deletion. Finish syncing to remove it from this device.'
      : 'This disconnects known assistants, clears your synced fitness record including any active workout, and removes this account from this device.'}</Text>
    {Platform.OS === 'ios' && <Text style={styles.detail}>Copies already saved to Apple Health will remain there.</Text>}
    {!deleted && <>
      <Text style={styles.body}>Stop editing on other devices first. To keep a copy, use Settings → Export record in the tracker.</Text>
      {!account && <Text style={styles.detail}>Anyone with your viewer key can still read older versions while relays keep them. Other devices may upload them again. Finish deletion on each device and remove saved secrets, exports and chats separately.</Text>}
      <Confirmation label="I understand I can’t undo this" checked={confirmed} change={setConfirmed} disabled={busy} />
    </>}
    {!!error && <Text style={styles.hint} accessibilityRole="alert">{error}</Text>}
    <Action title={busy ? 'Deleting…' : deleted ? 'Finish deletion' : 'Delete account'} icon="trash-2"
      tone="danger" disabled={busy || (!confirmed && !deleted)} onPress={submit} />
  </Page>
}

export function Logout({ back, backup, logout }: {
  back: () => void; backup: () => void; logout: () => Promise<void>
}) {
  const confirmation = 'I’ve saved my recovery secret'
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit() {
    if (!saved || busy) return
    setBusy(true)
    setError('')
    try {
      await logout()
    } catch (cause) {
      setError(cause instanceof Error && cause.message.trim() ? cause.message : 'Couldn’t log out. Please try again.')
    } finally {
      setBusy(false)
    }
  }
  return <Page title="Log out?" label="Settings" onBack={busy ? undefined : back}>
    <Text style={styles.body}>Logging out removes this account from this device. Connected assistants keep their access. Public relays reset every two months. Keep another synced device or export important records first.</Text>
    <Text style={styles.body}>You’ll need your recovery secret to log in again. Never share it with an assistant.</Text>
    {Platform.OS === 'ios' && <Text style={styles.detail}>Logging out clears Apple Health settings and receipts on this iPhone. Past exports remain in Apple Health.</Text>}
    <Action title="View recovery secret" icon="key" tone="outline" onPress={backup} disabled={busy} />
    <Confirmation label={confirmation} checked={saved} change={setSaved} disabled={busy} />
    {!!error && <Text style={styles.hint} accessibilityRole="alert">{error}</Text>}
    <Action title={busy ? 'Logging out…' : 'Log out'} onPress={submit} disabled={!saved || busy} />
  </Page>
}

export type SettingsPage = 'health' | 'reminders' | 'feedback' | 'install' | 'export' | 'delete' | 'terms' | 'privacy'

export default function Settings({ record, store, connect, backup, logout, page, setPage }: {
  store: ProfileStore
  page?: SettingsPage; setPage: (page?: SettingsPage) => void
  record: FitnessRecord; connect: () => void; backup: () => void; logout: () => void
}) {
  const desktop = useDesktop()
  const { health } = useContext(Health)
  const [error, setError] = useState('')
  const [exporting, setExporting] = useState(false)
  function close() { setPage(undefined); setError('') }
  if (page === 'health' && health) return <HealthSettings health={health} back={close} />
  if (page === 'reminders' && feedback) return <Reminders device={feedback} record={record} store={store} back={close} />
  if (page === 'feedback' && feedback) return <WorkoutFeedback device={feedback} back={close} />
  if (page === 'install') return <Page title="Install Nitka" onBack={close}>
    <Text style={styles.strong}>iPhone or iPad</Text>
    <Text style={styles.body}>In Safari, open Share, choose Add to Home Screen and tap Add.</Text>
    <Text style={styles.strong}>Android or desktop</Text>
    <Text style={styles.body}>In Chrome, use the browser menu and choose Install app or Add to Home screen.</Text>
    <Text style={styles.detail}>Save your recovery secret first. You may need it to log in to the installed app.</Text>
  </Page>
  if (page === 'export') return <Page title="Export record" onBack={close}>
    <Text style={styles.body}>Download your whole record, training and food, as Markdown and JSON in a ZIP file. Your recovery secret and connection credentials stay out of the export.</Text>
    <Text style={styles.detail}>The ZIP is unencrypted. Keep it private.</Text>
    {!!error && <Text style={styles.hint}>{error}</Text>}
    <Action title="Download ZIP" disabled={exporting} icon="download" onPress={async () => {
      setExporting(true)
      setError('')
      try { await download(record) } catch { setError('Unable to build the export. Wait for sync to finish and try again.') }
      finally { setExporting(false) }
    }} />
  </Page>
  return <ScrollView contentContainerStyle={[styles.page, desktop && styles.desktopPage]}>
    <Text style={[styles.title, desktop && styles.desktopTitle]} accessibilityRole="header">Settings</Text>
    <View style={desktop ? styles.columns : { gap: 20 }}>
      <View style={desktop && [styles.grow, { maxWidth: 580 }]}>
        <Text style={styles.label}>Account and access</Text>
        <Row title="Connections" icon="link" detail="ChatGPT, Claude and Protocol explorer" onPress={connect} />
        <Row title="Recovery secret" icon="key" onPress={backup} />
        <Row title="Export record" icon="download" onPress={() => setPage('export')} />
        <Row title="Log out" icon="log-out" onPress={logout} />
        <Row title="Delete account" icon="trash-2" onPress={() => setPage('delete')} />
      </View>
      <View style={desktop ? styles.aside : { gap: 20 }}>
        <View>
          <Text style={styles.label}>{health ? 'This iPhone' : 'App'}</Text>
          {health && <Row title="Apple Health" icon="activity" detail={healthStatus(health)} onPress={() => setPage('health')} />}
          {feedback && <Row title="Reminders" icon="clock" detail="Workout reminders and assistant alerts" onPress={() => setPage('reminders')} />}
          {feedback && <Row title="Workout feedback" icon="bell" detail="Haptics, sounds and timer alerts" onPress={() => setPage('feedback')} />}
          {Platform.OS === 'web' && <Row title="Install Nitka" icon="smartphone" onPress={() => setPage('install')} />}
          <Row title="Terms of service" icon="file-text" onPress={() => setPage('terms')} />
          <Row title="Privacy policy" icon="lock" onPress={() => setPage('privacy')} />
          <Row title="Nitka Protocol" icon="external-link" onPress={() => Linking.openURL('https://nitka.fit')} />
        </View>
        <Text style={styles.detail}>Nitka saves on this device and syncs encrypted changes through evolu.linky.fit and evolu.eu.freedomrelay.dev. You can keep logging offline.</Text>
      </View>
    </View>
  </ScrollView>
}
