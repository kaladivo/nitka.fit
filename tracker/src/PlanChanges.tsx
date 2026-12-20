import { useEffect, useState } from 'react'
import { Text, View } from 'react-native'
import type { ProfileStore } from '../../shared/types'
import type { Review } from './planReview'
import { Action, Icon, Page, Tap, styles as s } from './ui'

export default function PlanChanges({ review, store, event, back, open }: {
  review: Review; store: ProfileStore; event?: string; back: () => void; open: (id: string) => void
}) {
  const [sync, setSync] = useState<'waiting' | 'offline' | 'done'>('waiting')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const ready = !event || review.some(item => item.events.includes(event))
  useEffect(() => {
    if (ready || !store.syncPlan || sync !== 'waiting') return
    let cancelled = false
    store.syncPlan().catch(() => false).then(ok => {
      if (!cancelled) setSync(ok ? 'done' : 'offline')
    })
    return () => { cancelled = true }
  }, [store, ready, sync, event])

  async function done() {
    if (!store.saveAlerts || !store.alertState) return
    setSaving(true)
    try {
      const events = new Set([...store.alertState.read, ...review.flatMap(item => item.events)])
      const read = new Set(store.planEdits?.().filter(edit => events.has(edit.event)).map(edit => edit.event))
      await store.saveAlerts({ read: [...read] })
      back()
    } catch {
      setError('Couldn’t mark these changes as reviewed. Try again.')
      setSaving(false)
    }
  }

  if (!ready || !review.length) return <Page title="Plan changes" onBack={back}>
    {!ready && sync === 'waiting' ? <Text style={s.body}>Syncing your plan…</Text> :
      !ready && sync === 'offline' ? <>
        <Text style={s.body}>Waiting for sync. Reconnect to check your latest plan.</Text>
        <Action title="Try again" onPress={() => setSync('waiting')} />
      </> : <>
        <Text style={s.body}>No new changes for this alert.</Text>
        <Action title="View current plan" onPress={back} />
      </>}
  </Page>
  return <Page title="Plan changes" label="Assistant update" onBack={saving ? undefined : back}
    footer={<Action title="Done" onPress={done} disabled={saving} />}>
    <Text style={s.detail}>Already saved to your plan. Open an activity to see the details.</Text>
    <View>{review.map(item => <Tap key={item.id} disabled={item.removed} onPress={() => open(item.id)}
      label={[item.actor, item.title, ...item.lines].join('. ')} style={{ ...s.spread, ...s.rule, paddingVertical: 16 }}>
      <View style={[s.grow, { gap: 6 }]}>
        <Text style={s.label}>{item.actor}</Text>
        <Text style={s.heading}>{item.title}</Text>
        {item.lines.map((line, i) => <Text style={s.strong} key={i}>{line}</Text>)}
      </View>
      {!item.removed && <Icon name="chevron-right" />}
    </Tap>)}</View>
    {!!error && <Text accessibilityRole="alert" style={s.hint}>{error}</Text>}
  </Page>
}
