import { useEffect, useState } from 'react'
import { Text, View } from 'react-native'
import type { Session } from '../../shared/types'
import { nameOf, setText, target } from './record'
import { Action, Field, Page, styles as s, useDesktop } from './ui'
import { CancelSession, type Controls } from './live/Frame'
import { isMeditation } from './live/bell'
import { clock, isStrength, numeric, running, seconds, steps, toggleTimer, update } from './live/model'
import Strength, { type StrengthPage } from './live/Strength'
import Timer from './live/Timer'

export type LivePage = 'edit' | 'finish' | StrengthPage
type Props = Omit<Controls, 'elapsed' | 'finish'> & {
  page?: LivePage; open: (page: LivePage) => void; log: () => void
}

export default function Live(props: Props) {
  return <SessionScreen key={props.session.id} {...props} />
}

function SessionScreen(props: Props) {
  const { activity, session, save, onClose, page, open } = props
  const [now, setNow] = useState(Date.now)
  const gps = useState(false)
  const active = running(session)
  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(timer)
  }, [active])

  const distance = !!activity.targetKm || session.distanceKm != null || /^(run|running|walk|walking|cycling|biking|hiking|swimming)$/i.test(activity.activity)
  const quiet = isMeditation(activity)
  const controls = { ...props, elapsed: seconds(session, now), finish() {
    if (active) save(toggleTimer(session))
    open('finish')
  } }
  if (session.status !== 'in_progress') return <Page title="Session closed" onBack={onClose}>
    <Text style={s.body}>This session has been {session.status}.</Text>
  </Page>
  if (page === 'edit' || page === 'finish') return <Review controls={controls} finishing={page === 'finish'}
    distance={distance} quiet={quiet} back={props.back} />
  if (isStrength(activity, session)) return <Strength {...controls} page={page} />
  return <Timer controls={controls} distance={distance} quiet={quiet} gps={gps} edit={() => open('edit')} />
}

function Review({ controls, finishing, distance, quiet, back }: {
  controls: Controls; finishing: boolean; distance: boolean; quiet: boolean; back: () => void
}) {
  const { save, onClose, activity, session, elapsed } = controls
  const desktop = useDesktop()
  const [initial] = useState(session)
  const [km, setKm] = useState(String(session.distanceKm ?? ''))
  const [hr, setHr] = useState(String(session.avgHr ?? ''))
  const [rpe, setRpe] = useState(String(session.rpe ?? ''))
  const [minutes, setMinutes] = useState(String(Math.floor(elapsed / 60)))
  const [secs, setSecs] = useState(String(elapsed % 60))
  const [notes, setNotes] = useState(session.notes ?? '')
  const [error, setError] = useState('')
  const remaining = steps(activity, session).reduce((sum, step) => sum + Math.max(0, step.sets - step.done), 0)

  function submit() {
    const changes: Partial<Session> = {}
    if (notes !== (initial.notes ?? '')) changes.notes = notes.trim() || undefined
    if (distance) {
      if (km && !Number.isFinite(numeric(km))) return setError('Enter the distance in kilometres.')
      if (hr && !(numeric(hr, true) >= 1)) return setError('Enter a positive whole number for heart rate.')
      if (km !== String(initial.distanceKm ?? '')) changes.distanceKm = km ? numeric(km) : undefined
      if (hr !== String(initial.avgHr ?? '')) changes.avgHr = hr ? numeric(hr, true) : undefined
    }
    if (!quiet) {
      if (rpe && !(numeric(rpe) <= 10)) return setError('Rate your effort from 0 to 10.')
      if (rpe !== String(initial.rpe ?? '')) changes.rpe = rpe ? numeric(rpe) : undefined
    }
    if (finishing) {
      const duration = numeric(minutes, true) * 60 + numeric(secs, true)
      if (!Number.isSafeInteger(duration) || Number(secs) >= 60) return setError('Enter whole minutes and 0 to 59 seconds.')
      changes.durationSeconds = duration
      changes.status = 'completed'
    }
    save(update(session, changes))
    if (finishing) onClose()
    else back()
  }

  const fields = <>
    {remaining > 0 && <Text style={s.body}>You have {remaining} {remaining === 1 ? 'set' : 'sets'} left. Only logged sets will be saved.</Text>}
    {finishing && <View style={s.row}>
      <View style={s.grow}><Field label="Minutes" keyboardType="number-pad" value={minutes} onChangeText={setMinutes} selectTextOnFocus /></View>
      <View style={s.grow}><Field label="Seconds" keyboardType="number-pad" value={secs} onChangeText={setSecs} selectTextOnFocus /></View>
    </View>}
    {distance && <>
      <Field label="Distance (km)" keyboardType="decimal-pad" value={km} onChangeText={setKm} placeholder="0.00" selectTextOnFocus />
      <Field label="Average heart rate (bpm)" keyboardType="number-pad" value={hr} onChangeText={setHr} placeholder="Optional" />
    </>}
    {!quiet && <Field label="Effort (0–10)" keyboardType="decimal-pad" value={rpe} onChangeText={setRpe} placeholder="Optional" />}
    <Field label="Session notes" multiline value={notes} onChangeText={setNotes} placeholder="Optional" />
  </>
  const logged = session.exercises?.map((result, i) => result.sets.length > 0 && <View key={i} style={{ gap: 5 }}>
    <Text style={s.strong}>{result.name}</Text>
    {result.sets.map((set, j) => <Text style={s.detail} key={j}>{setText(set)}</Text>)}
  </View>)
  const actions = <>
    {!!error && <Text accessibilityRole="alert" style={s.hint}>{error}</Text>}
    <Action title={finishing ? 'Complete session' : 'Save readings'} icon="check" onPress={submit} />
    {finishing && <CancelSession controls={controls} />}
  </>
  return <Page title={finishing ? 'Finish session' : 'Edit readings'} desktopWidth={1080} label={nameOf(activity)} onBack={back}
    footer={!desktop && actions}>
    {desktop ? <View style={s.columns}>
      <View style={[s.grow, { gap: 18 }]}>
        <View style={[s.rule, { paddingBottom: 16, gap: 6 }]}>
          <Text style={s.label}>{finishing ? 'Elapsed' : running(session) ? 'Live' : 'Paused'}</Text>
          <Text style={[s.title, s.desktopTitle, { fontVariant: ['tabular-nums'] }]}>{clock(elapsed)}</Text>
          {!!target(activity) && <Text style={s.detail}>Planned · {target(activity)}</Text>}
        </View>
        {logged}
      </View>
      <View style={[s.grow, { gap: 20 }]}>{fields}{actions}</View>
    </View> : <>{fields}{logged}</>}
  </Page>
}
