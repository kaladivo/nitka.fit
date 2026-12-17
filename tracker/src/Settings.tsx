import { useState } from 'react'
import { Linking, Pressable, ScrollView, Text, View } from 'react-native'
import type { FitnessRecord, ProfileStore } from '../../shared/types'
import { Action, Icon, Page, Row, styles } from './ui'
import { download } from './export'

type AccountActions = { backup: () => void; logout: () => Promise<void> }

function Logout({ back, backup, logout }: AccountActions & { back: () => void }) {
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
      setBusy(false)
      setError(cause instanceof Error ? cause.message : 'Couldn’t log out. Please try again.')
    }
  }
  return <Page title="Log out?" label="Settings" onBack={busy ? undefined : back}>
    <Text style={styles.body}>Logging out removes your account and data from this device only. Your encrypted record stays on the relays. Connected assistants keep their access.</Text>
    <Text style={styles.body}>You’ll need your recovery secret to log in again. Never share it with an assistant.</Text>
    <Action title="View recovery secret" icon="key" tone="outline" onPress={backup} disabled={busy} />
    <Pressable accessibilityRole="checkbox" aria-checked={saved} accessibilityState={{ disabled: busy }}
      disabled={busy} onPress={() => setSaved(!saved)} style={[styles.row, { minHeight: 44 }]}>
      <Icon name={saved ? 'check-square' : 'square'} />
      <Text style={[styles.strong, styles.grow]}>I’ve saved my recovery secret</Text>
    </Pressable>
    {!!error && <Text style={styles.hint} accessibilityRole="alert">{error}</Text>}
    <Action title={busy ? 'Logging out…' : 'Log out'} onPress={submit} disabled={!saved || busy} />
  </Page>
}

export default function Settings({ record, connect, backup, logout }: AccountActions & {
  store: ProfileStore; record: FitnessRecord; connect: () => void
}) {
  const [page, setPage] = useState<'logout' | 'install' | 'export'>()
  const [error, setError] = useState('')
  function close() { setPage(undefined); setError('') }
  if (page === 'logout') return <Logout back={close} backup={backup} logout={logout} />
  if (page === 'install') return <Page title="Install Nitka" onBack={close}>
    <Text style={styles.strong}>iPhone or iPad</Text>
    <Text style={styles.body}>In Safari, open Share, choose Add to Home Screen and tap Add.</Text>
    <Text style={styles.strong}>Android or desktop</Text>
    <Text style={styles.body}>In Chrome, use the browser menu and choose Install app or Add to Home screen.</Text>
    <Text style={styles.detail}>Save your recovery secret first. You may need it to log in to the installed app.</Text>
  </Page>
  if (page === 'export') return <Page title="Export record" onBack={close}>
    <Text style={styles.body}>Download all six parts of your fitness record as Markdown and JSON in a ZIP file. Your recovery secret and connection credentials stay out of the export.</Text>
    <Text style={styles.detail}>The ZIP is unencrypted. Keep it private.</Text>
    {!!error && <Text style={styles.hint}>{error}</Text>}
    <Action title="Download ZIP" icon="download" onPress={() => {
      setError('')
      try { download(record) } catch { setError('Unable to build the export. Wait for sync to finish and try again.') }
    }} />
  </Page>
  return <ScrollView contentContainerStyle={styles.page}>
    <Text style={styles.title} accessibilityRole="header">Settings</Text>
    <View>
      <Text style={styles.label}>Profile and access</Text>
      <Row title="Connections" icon="link" detail="ChatGPT, Claude and Protocol explorer" onPress={connect} />
      <Row title="Recovery secret" icon="key" onPress={backup} />
      <Row title="Export record" icon="download" onPress={() => setPage('export')} />
      <Row title="Log out" icon="log-out" onPress={() => setPage('logout')} />
    </View>
    <View>
      <Text style={styles.label}>App</Text>
      <Row title="Install Nitka" icon="smartphone" onPress={() => setPage('install')} />
      <Row title="Nitka Protocol" icon="external-link" onPress={() => Linking.openURL('https://nitka.fit')} />
    </View>
    <Text style={styles.detail}>Nitka saves on this device and syncs encrypted changes through evolu.linky.fit and evolu.eu.freedomrelay.dev. You can keep logging offline.</Text>
  </ScrollView>
}
