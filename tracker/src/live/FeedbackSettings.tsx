import { useEffect, useState } from 'react'
import { AppState, Linking, Switch, Text, View } from 'react-native'
import { Action, colors, Icon, Page, styles as s, Tap } from '../ui'
import type { Cue, Feedback, FeedbackSettings, Preference } from './feedback'

export function WorkoutFeedback({ device, back }: { device: Feedback; back: () => void }) {
  const [values, setValues] = useState<FeedbackSettings>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    function refresh() {
      device.feedbackSettings().then(settings => {
        setValues(settings)
        setError('')
      }).catch(() => setError("Couldn't read feedback settings."))
    }
    refresh()
    const listener = AppState.addEventListener('change', state => { if (state === 'active') refresh() })
    return () => listener.remove()
  }, [device])

  async function change(name: Preference, enabled: boolean) {
    setBusy(true)
    setError('')
    try { setValues(await device.setFeedback(name, enabled)) }
    catch { setError("Couldn't update feedback. Try again.") }
    finally { setBusy(false) }
  }

  function option(name: Preference, title: string, detail: string, preview?: Cue) {
    return <View style={[s.spread, s.rule, { paddingVertical: 14 }]}>
      <View style={s.grow}>
        <Text style={s.strong}>{title}</Text>
        <Text style={s.detail}>{detail}</Text>
      </View>
      {preview && <Tap label={'Preview ' + title} style={s.touch} onPress={() => {
        setError('')
        device.playCue(preview, true).catch(() => setError('Preview unavailable.'))
      }}><Icon name="play-circle" size={22} /></Tap>}
      <Switch style={{ alignSelf: 'center' }} accessibilityLabel={title} accessibilityHint={detail} disabled={busy}
        trackColor={{ true: colors.accent }} value={!!values?.[name]}
        onValueChange={enabled => change(name, enabled)} />
    </View>
  }
  const problem = values?.denied ? 'Allow notifications in iOS Settings to get timer alerts.'
    : !values?.alerts ? undefined
    : !values.lockScreen ? 'Lock Screen notifications are off in iOS Settings.'
    : !values.sound && (values.rest || values.bell) ? 'Notification sounds are off in iOS Settings.'
    : values.sensitive && !values.timeSensitive ? 'Time Sensitive alerts are off in iOS Settings.' : undefined
  return <Page title="Workout feedback" label="Settings" onBack={back}>
    {values && <>
      <View>
        <Text style={s.label}>On this iPhone</Text>
        {option('haptics', 'In-app haptics', 'Feel a tap when you log a set, finish a rest or hold, or save a workout.', 'set')}
        {option('rest', 'Rest and hold tone', 'Two notes when rest ends or a hold reaches its target.', 'rest')}
        {option('bell', 'Meditation bell', 'Rings at your goal, even in Silent mode. Uses media volume.', 'bell')}
      </View>
      <Text style={s.detail}>Sounds mix with music. The rest and hold tone respects Silent mode.</Text>
      <View>
        <Text style={s.label}>Notifications</Text>
        {!values.denied && option('alerts', 'Timer alerts', 'Get a notification when rest ends, a hold reaches its target or you reach your meditation goal in the background.')}
        {values.alerts && !values.denied && option('sensitive', 'Time Sensitive rest alerts', 'Let rest alerts through when your Focus allows it.')}
      </View>
      {problem && <><Text style={s.hint}>{problem}</Text>
        <Action title="Open iOS Settings" tone="outline" icon="external-link" onPress={() => void Linking.openSettings()} /></>}
      {values.alerts && !values.denied && <Text style={s.detail}>iOS controls notification sounds, vibration and delivery.</Text>}
    </>}
    {!!error && <Text accessibilityRole="alert" style={s.hint}>{error}</Text>}
  </Page>
}
