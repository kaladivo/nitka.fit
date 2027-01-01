import { Text, View } from 'react-native'
import { documentView } from './markdown'
import { Action, Page, Row, styles } from './ui'

const notices: Record<Notice | 'revision', string> = require('./notices.json')
export type Notice = 'terms' | 'privacy'
export const revision = notices.revision

export function NoticePage({ page, back }: { page: Notice; back: () => void }) {
  const title = page === 'terms' ? 'Terms of service' : 'Privacy policy'
  const { content } = documentView(notices[page].replace(/^# .+\n/, ''), title)
  return <Page title={title} onBack={back}>{content}</Page>
}

export function Signup({ back, show, create, busy, error }: {
  back: () => void; show: (page: Notice) => void; create: () => void; busy: boolean; error?: string
}) {
  return <Page title="Create account" onBack={busy ? undefined : back}>
    <Text style={styles.body}>Your record lives on this device. Nitka syncs encrypted copies across your devices.</Text>
    <Text style={styles.body}>Use Nitka for training and everyday food only. Keep medical records, diagnoses and treatment information out of your record and assistant requests.</Text>
    <View>
      <Row title="Terms of service" icon="file-text" disabled={busy} onPress={() => show('terms')} />
      <Row title="Privacy policy" icon="lock" disabled={busy} onPress={() => show('privacy')} />
    </View>
    <Text style={styles.detail}>By creating an account, you agree to the Terms of Service and acknowledge the Privacy Policy.</Text>
    {!!error && <Text style={styles.hint} accessibilityRole="alert">{error}</Text>}
    <View style={{ maxWidth: 420 }}>
      <Action title={busy ? 'Creating account…' : 'Agree and create account'} disabled={busy} onPress={create} />
    </View>
  </Page>
}
