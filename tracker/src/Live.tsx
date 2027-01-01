import { useContext, useEffect, useState } from 'react'
import { Text, View } from 'react-native'
import type { Session } from '../../shared/types'
import { Health, HealthChoice } from './AppleHealth'
import { preview, type Choice } from './health'
import { nameOf, target } from './record'
import { Action, Field, Page, styles as s, useDesktop } from './ui'
import { CancelSession, type Controls } from './live/Frame'
import { isMeditation } from './live/bell'
import { clock, heldStep, isStrength, numeric, running, seconds, steps, toggleTimer, update } from './live/model'
import { Recap } from './live/Recap'
import { LoggedExercises } from './live/SetEditor'
import Strength, { type StrengthPage } from './live/Strength'
import Timer from './live/Timer'

export type LivePage = 'edit' | 'finish' | StrengthPage
type Props = Omit<Controls, 'elapsed' | 'finish'> & {
  complete: (session: Session, choice?: Choice) => void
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
  // Links can ask to finish during a hold. Go back to it, so its time isn't lost.
  const finishing = page === 'finish'
  const holding = finishing && !!heldStep(steps(activity, session), session)
  const { back } = props
  useEffect(() => { if (holding) back() }, [holding, back])
  const controls = { ...props, elapsed: seconds(session, now), finish() {
    if (active) save(toggleTimer(session))
    open('finish')
  } }
  if (session.status !== 'in_progress') return <Page title="Session closed" onBack={onClose}>
    <Text style={s.body}>This session has been {session.status}.</Text>
  </Page>
  if (page === 'edit' || finishing && !holding) return <Review complete={props.complete} controls={controls} finishing={finishing}
    distance={distance} quiet={quiet} back={back} />
  if (isStrength(activity, session)) return <Strength {...controls} page={finishing ? undefined : page} />
  return <Timer controls={controls} distance={distance} quiet={quiet} gps={gps} edit={() => open('edit')} />
}

function Review({ controls, finishing, distance, quiet, back, complete }: {
  complete: Props['complete']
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
  const { health } = useContext(Health)
  const [checked, setChecked] = useState(true)
  const duration = numeric(minutes, true) * 60 + numeric(secs, true)
  const end = Date.parse(session.startedAt ?? '') + duration * 1000
  const [, updateClock] = useState(0)
  useEffect(() => {
    const wait = end - Date.now()
    if (!finishing || !health?.connected || !(wait > 0 && wait < 2147483647)) return
    const timeout = setTimeout(() => updateClock(Date.now()), wait + 10)
    return () => clearTimeout(timeout)
  }, [end, finishing, health?.connected])
  const choice = finishing && health?.connected ? preview({
    ...session, durationSeconds: duration, distanceKm: distance && km ? numeric(km) : undefined,
  }, health.access) : undefined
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
      if (!Number.isSafeInteger(duration) || Number(secs) >= 60) return setError('Enter whole minutes and 0 to 59 seconds.')
      changes.durationSeconds = duration
      changes.status = 'completed'
    }
    const next = update(session, changes)
    if (finishing) {
      complete(next, choice && 'entry' in choice && !checked ? { reason: 'You skipped this export.' } : choice)
      onClose()
    } else {
      save(next)
      back()
    }
  }

  const strength = isStrength(activity, session)
  const recap = finishing && strength && <Recap session={session} record={controls.record} elapsed={elapsed} />
  const time = finishing && <View style={s.row}>
    <View style={s.grow}><Field label="Minutes" keyboardType="number-pad" value={minutes} onChangeText={setMinutes} selectTextOnFocus /></View>
    <View style={s.grow}><Field label="Seconds" keyboardType="number-pad" value={secs} onChangeText={setSecs} selectTextOnFocus /></View>
  </View>
  const fields = <>
    {remaining > 0 && <Text style={s.body}>You have {remaining} {remaining === 1 ? 'set' : 'sets'} left. Only logged sets will be saved.</Text>}
    {!strength && time}
    {distance && <>
      <Field label="Distance (km)" keyboardType="decimal-pad" value={km} onChangeText={setKm} placeholder="0.00" selectTextOnFocus />
      <Field label="Average heart rate (bpm)" keyboardType="number-pad" value={hr} onChangeText={setHr} placeholder="Optional" />
    </>}
    {!quiet && <Field label="Effort (0–10)" keyboardType="decimal-pad" value={rpe} onChangeText={setRpe} placeholder="Optional" />}
    <Field label="Session notes" multiline value={notes} onChangeText={setNotes} placeholder="Optional" />
    {strength && time}
  </>
  const logged = <LoggedExercises session={session} edit={controls.edit} />
  const actions = <>
    {!!error && <Text accessibilityRole="alert" style={s.hint}>{error}</Text>}
    {choice && <HealthChoice choice={choice} checked={checked} toggle={() => setChecked(!checked)}
      distanceOff={'entry' in choice && (choice.entry.activity === 'running' || choice.entry.activity === 'walking')
        && numeric(km) > 0 && !health?.access.distance} />}
    <Action title={finishing ? quiet ? 'Save meditation' : 'Complete session' : 'Save readings'} icon="check" onPress={submit} />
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
        {recap}
        {logged}
      </View>
      <View style={[s.grow, { gap: 20 }]}>{fields}{actions}</View>
    </View> : <>{recap}{fields}{logged}</>}
  </Page>
}
