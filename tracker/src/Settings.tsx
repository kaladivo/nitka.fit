import { useState } from 'react'
import { Linking, ScrollView, Text, View } from 'react-native'
import type { FitnessRecord, ProfileStore } from '../../shared/types'
import { Action, Field, Page, Row, styles } from './ui'
import { download } from './export'

export function Restore({ back, restore }: {back: () => void; restore: (phrase: string) => Promise<void>}) {
  const [phrase, setPhrase] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const words = phrase.trim().toLowerCase().split(/\s+/)
  async function submit() {
    if (busy) return
    if (words.length !== 24) return setError('Enter all 24 words in order.')
    setBusy(true)
    setError('')
    try {
      await restore(words.join(' '))
    } catch {
      setBusy(false)
      setError('Couldn’t open this profile. Check the word order and spelling.')
    }
  }
  return <Page title="Restore a profile" label="Recovery" onBack={busy ? undefined : back}>
    <Text style={styles.body}>This switches profiles on this device. Save your current recovery phrase in Settings first so you can switch back.</Text>
    <Field label="24-word recovery phrase" autoCorrect={false} autoComplete="off" autoCapitalize="none" spellCheck={false}
      multiline editable={!busy} value={phrase} onChangeText={setPhrase} style={{ minHeight: 160 }} />
    <Text style={styles.detail}>Enter your phrase only in the tracker. Your records will sync from the relays when online.</Text>
    {!!error && <Text style={styles.hint} accessibilityRole="alert">{error}</Text>}
    <Action title={busy ? 'Restoring…' : 'Restore profile'} onPress={submit} disabled={busy} />
  </Page>
}

export default function Settings({ store, record, connect, restore }: {
  store: ProfileStore; record: FitnessRecord; connect: () => void; restore: () => void
}) {
  const [page, setPage] = useState<'backup' | 'install' | 'export'>()
  const [visible, setVisible] = useState(false)
  const [error, setError] = useState('')
  function close() { setVisible(false); setPage(undefined); setError('') }
  if (page === 'backup') return <Page title="Recovery phrase" onBack={close}>
    <Text style={styles.body}>Save all 24 words in order in a safe place. Anyone with them can open your profile, including your training history and notes.</Text>
    <Text style={styles.body}>Never share this phrase with an assistant. Nitka can’t recover it if you lose access to this device.</Text>
    {visible && <Text selectable style={[styles.strong, { lineHeight: 30 }]}>{store.phrase}</Text>}
    <Action title={visible ? 'Hide phrase' : 'Reveal phrase'} icon={visible ? 'eye-off' : 'eye'} onPress={() => setVisible(!visible)} />
  </Page>
  if (page === 'install') return <Page title="Install Nitka" onBack={close}>
    <Text style={styles.strong}>iPhone or iPad</Text>
    <Text style={styles.body}>In Safari, open Share, choose Add to Home Screen and tap Add.</Text>
    <Text style={styles.strong}>Android or desktop</Text>
    <Text style={styles.body}>In Chrome, use the browser menu and choose Install app or Add to Home screen.</Text>
    <Text style={styles.detail}>Save your recovery phrase first. Some browsers keep a separate profile for installed apps. Restore it there to keep your history in sync.</Text>
  </Page>
  if (page === 'export') return <Page title="Export record" onBack={close}>
    <Text style={styles.body}>Download all six parts of your fitness record as Markdown and JSON in a ZIP file. Your recovery phrase and connection credentials stay out of the export.</Text>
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
      <Row title="Recovery phrase" icon="key" onPress={() => setPage('backup')} />
      <Row title="Restore a profile" icon="refresh-cw" onPress={restore} />
      <Row title="Export record" icon="download" onPress={() => setPage('export')} />
    </View>
    <View>
      <Text style={styles.label}>App</Text>
      <Row title="Install Nitka" icon="smartphone" onPress={() => setPage('install')} />
      <Row title="Nitka Protocol" icon="external-link" onPress={() => Linking.openURL('https://nitka.fit')} />
    </View>
    <Text style={styles.detail}>Nitka saves on this device and syncs encrypted changes through evolu.linky.fit and evolu.eu.freedomrelay.dev. You can keep logging offline.</Text>
  </ScrollView>
}
