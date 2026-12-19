import { useEffect, useState } from 'react'
import { Text, View } from 'react-native'
import { RecoveryForm } from './Account'
import { revoke } from './connections/api'
import type { ProfileDeletion } from './platform'
import { DeleteAccount } from './Settings'
import { Action, colors, Page, styles, useDesktop } from './ui'

const exit = () => window.location.replace('/')

export default function DeleteProfile() {
  const desktop = useDesktop()
  const [review, setReview] = useState<ProfileDeletion | 'loading' | 'done' | 'unavailable' | null>('loading')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    window.loadNitka().then(sync => sync.prepareDeletion()).then(setReview, () => setReview('unavailable'))
  }, [])

  async function check(secret: string) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const sync = await window.loadNitka().catch(() => {
        throw new Error('Couldn’t load Nitka. Reconnect and try again.')
      })
      setReview(await sync.prepareDeletion(secret))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Check your recovery secret and try again.')
    } finally {
      setBusy(false)
    }
  }

  function content() {
    if (review === 'loading') return <Page title="Delete profile" onBack={exit}>
      <Text style={styles.body}>Checking whether you’re signed in…</Text>
    </Page>
    if (review === 'unavailable') return <Page title="Delete profile" onBack={exit}>
      <Text accessibilityRole="alert" style={styles.hint}>Couldn’t check your login. Check your connection and allow browser storage, then try again.</Text>
      <Action title="Try again" onPress={() => window.location.reload()} />
    </Page>
    if (review === 'done') return <Page title="Profile deleted" onBack={exit}>
      <Text style={styles.body}>Your current synced record is clear. Open Nitka on each other device and choose Finish deletion.</Text>
      <Text style={styles.detail}>Older versions may remain readable with a viewer key while relays keep them. Remove saved secrets, exports and assistant chats separately.</Text>
      <Action title="Open tracker" onPress={exit} />
    </Page>
    if (review) return <DeleteAccount account={review} deleted={false} back={review.signedIn ? exit : () => setReview(null)}
      remove={async () => {
        await review.remove(revoke)
        setReview('done')
      }} />
    return <Page title="Delete profile" onBack={busy ? undefined : exit}>
      <Text style={styles.body}>Enter your recovery secret (seed) to review which Nitka account to delete. Your secret stays in this browser.</Text>
      <Text style={styles.detail}>Deletion clears your current synced record and disconnects known assistants. Both sync relays must be online. Older versions can remain on the relays.</Text>
      <RecoveryForm busy={busy} title={busy ? 'Checking…' : 'Review deletion'} submit={check} />
      {!!error && <Text style={styles.hint} accessibilityRole="alert">{error}</Text>}
    </Page>
  }

  return <View style={{ flex: 1, width: '100%', maxWidth: desktop ? undefined : 580, marginHorizontal: 'auto', backgroundColor: colors.bg }}>
    {content()}
  </View>
}
