import { createContext, useContext, useRef, useState, type ReactNode } from 'react'
import { Modal, ScrollView, Text, View } from 'react-native'
import Body, { type Slug } from 'react-muscle-highlighter'
import type { Session } from '../../../shared/types'
import { dateText, setText } from '../record'
import { Action, colors, Field, Icon, Row, styles as s, Tap } from '../ui'
import { resolveExercise, search, type Movement } from '../../../shared/exercises'
import { exerciseHistory, type ExerciseRef } from './library'

export const ShowExercise = createContext<(exercise: ExerciseRef) => void>(() => {})

export function ExerciseLink({ name, exerciseId, children, video }: ExerciseRef & { children?: ReactNode; video?: boolean }) {
  const show = useContext(ShowExercise)
  return <Tap label={'View ' + name + ' details and history'} onPress={() => show({ name, exerciseId })}
    style={{ ...s.row, gap: 7, minHeight: 44, flexShrink: 1, minWidth: 36, justifyContent: 'center' }}>
    {children}
    <Icon name={video ? 'play-circle' : 'info'} size={children ? 17 : 19} color={colors.muted} />
  </Tap>
}

const regions: Record<string, Slug> = {
  Chest: 'chest', Shoulders: 'deltoids', 'Rear delts': 'deltoids', Biceps: 'biceps', Triceps: 'triceps',
  Forearms: 'forearm', Lats: 'upper-back', 'Upper back': 'upper-back', 'Middle back': 'upper-back',
  'Lower back': 'lower-back', Traps: 'trapezius', Abs: 'abs', Obliques: 'obliques', Glutes: 'gluteal',
  Quads: 'quadriceps', Hamstrings: 'hamstring', Adductors: 'adductors', Calves: 'calves',
  Tibialis: 'tibialis', Neck: 'neck', Hands: 'hands', Feet: 'feet',
}

function Muscles({ primary, secondary }: Movement) {
  const groups = [
    { label: 'Primary', muscles: primary, color: colors.accent },
    { label: 'Secondary', muscles: secondary, color: '#F6A685' },
  ]
  const data = groups.slice().reverse().flatMap(({ muscles, color }) =>
    muscles.filter(name => regions[name]).map(name => ({ slug: regions[name], color })))
  return <View style={[s.spread, { flexWrap: 'wrap' }]}>
    <View style={{ flexGrow: 1, flexBasis: 102, gap: 12 }}>
      {groups.map(({ label, muscles, color }) => muscles.length > 0 && <View key={label}>
        <View style={[s.row, { gap: 6 }]}>
          <View style={{ width: 9, height: 9, borderRadius: 2, backgroundColor: color }} />
          <Text style={s.label}>{label}</Text>
        </View>
        <Text style={s.strong}>{muscles.join(', ')}</Text>
      </View>)}
    </View>
    {primary.some(name => regions[name]) && <View style={[s.row, { gap: 2 }]} pointerEvents="none" aria-hidden>
      {(['front', 'back'] as const).map(side => <Body key={side} side={side} data={data} scale={0.35}
        defaultFill="#C4C8C1" border="none" />)}
    </View>}
  </View>
}

function Demo({ video, name }: Movement) {
  const [unavailable, setUnavailable] = useState(false)
  const clip = useRef<HTMLVideoElement>(null)
  const [paused, setPaused] = useState(true)
  if (unavailable) return <Text style={s.detail}>Demo unavailable. Reopen when online to try again.</Text>
  return <View style={{ borderRadius: 12, overflow: 'hidden', backgroundColor: colors.ink }}>
    <video ref={clip} src={'/exercises/' + video + '.mp4'} aria-label={name + ' demonstration'} playsInline muted loop
      style={{ width: '100%', aspectRatio: '16/9', display: 'block' }}
      autoPlay={!window.matchMedia('(prefers-reduced-motion: reduce)').matches}
      onError={() => setUnavailable(true)} onPlay={() => setPaused(false)} onPause={() => setPaused(true)} />
    <Tap label={paused ? 'Play demo' : 'Pause demo'} onPress={() => {
      if (paused) void clip.current?.play().catch(() => setPaused(true))
      else clip.current?.pause()
    }} style={{ ...s.touch, position: 'absolute', right: 10, bottom: 10, width: 44, borderRadius: 22,
      backgroundColor: 'rgba(0,0,0,.62)' }}>
      <Icon name={paused ? 'play' : 'pause'} size={18} color={colors.paper} />
    </Tap>
  </View>
}

function History({ entries }: { entries: ReturnType<typeof exerciseHistory> }) {
  const [limit, setLimit] = useState(10)
  if (!entries.length) return <Text style={s.detail}>Your sets will appear here after you complete a session.</Text>
  return <View style={{ gap: 22 }}>
    {entries.slice(0, limit).map(({ id, startedAt, sets }) => <View key={id}>
      <View style={[s.spread, { borderBottomWidth: 1, borderColor: colors.ink, paddingBottom: 8 }]}>
        <Text style={[s.heading, { fontSize: 24 }]}>{dateText(startedAt.slice(0, 10), { day: 'numeric', month: 'short', year: 'numeric' })}</Text>
        <Text style={s.label}>{startedAt.slice(11, 16)}</Text>
      </View>
      {sets.map((set, i) => <View key={i} style={[s.row, s.rule, { minHeight: 42, paddingVertical: 8 }]}>
        <Text style={[s.label, { width: 22 }]}>{String(i + 1).padStart(2, '0')}</Text>
        <Text style={[set.isWarmup ? s.detail : s.strong, s.grow]}>{setText(set)}</Text>
      </View>)}
    </View>)}
    {entries.length > limit && <Tap onPress={() => setLimit(limit + 10)} style={s.touch}>
      <Text style={s.strong}>Show older sessions</Text>
    </Tap>}
  </View>
}

type Link = (id?: string) => void

function LinkExercise({ exercise, link }: { exercise: ExerciseRef; link: Link }) {
  const [query, setQuery] = useState('')
  const [selected, select] = useState<Movement>()
  const results = search(query).slice(0, 10)
  return <>
    <Text style={s.body}>Link matching “{exercise.name}” entries in this workout and its plan. Your wording and sets stay the same.</Text>
    <Field label="Search the library" placeholder="Exercise, muscle or equipment" value={query} onChangeText={value => {
      setQuery(value)
      select(undefined)
    }} />
    {selected ? <>
      <Text style={s.strong}>{selected.name}</Text>
      <Action title="Save link" icon="link" onPress={() => link(selected.id)} />
      <Action title="Choose another" tone="outline" onPress={() => select(undefined)} />
    </> : <View>
      {exercise.exerciseId && <Row title="Remove link" detail="Match by name again" icon="x-circle" onPress={() => link()} />}
      {results.map(item => <Row key={item.id} title={item.name} detail={[...item.primary, ...item.equipment].join(' · ')}
        selected={item.id === exercise.exerciseId} onPress={() => select(item)} />)}
      {!results.length && <Text style={s.detail}>No matches. Try a shorter name.</Text>}
    </View>}
  </>
}

export function ExerciseDetails({ exercise, sessions, close, link }: {
  exercise: ExerciseRef; sessions: Session[]; close: () => void; link?: Link
}) {
  const { name, exerciseId } = exercise
  const item = resolveExercise(name, exerciseId)
  const title = item?.name ?? name
  const entries = exerciseHistory(sessions, exercise)
  const [tab, setTab] = useState(item ? 'Overview' : 'History')
  const tabs = item ? ['Overview', 'History'] : ['History']
  if (link) tabs.push('Link')
  return <Modal transparent accessibilityLabel={title} onRequestClose={close}>
    <View style={{ flex: 1, backgroundColor: 'rgba(14,17,15,.5)', justifyContent: 'center', paddingHorizontal: 10 }}>
      <View style={{ width: '100%', maxWidth: 500, maxHeight: '92%', alignSelf: 'center', backgroundColor: colors.bg,
        borderRadius: 20, paddingTop: 16, overflow: 'hidden' }}>
        <View style={{ paddingHorizontal: 20 }}>
          <View style={[s.spread, { alignItems: 'flex-start' }]}>
            <View style={[s.grow, { gap: 4 }]}>
              <Text style={s.label}>{item ? item.equipment.join(' · ') || 'Exercise' : 'Custom exercise'}</Text>
              <Text accessibilityRole="header" numberOfLines={3} style={[s.title, { fontSize: 31, lineHeight: 33 }]}>{title}</Text>
            </View>
            <Tap label="Close exercise details" onPress={close} style={{ ...s.touch, width: 44, borderRadius: 22, backgroundColor: '#E4E6DF' }}>
              <Icon name="x" />
            </Tap>
          </View>
          <View style={[s.row, s.rule, { gap: 18, marginTop: 8, flexWrap: 'wrap' }]}>
            {tabs.map(label => {
              const selected = tab === label
              const title = label === 'Link' ? exerciseId ? 'Change link' : 'Link to library' : label
              return <Tap key={label} selected={selected} label={title} onPress={() => setTab(label)}
                style={{ ...s.touch, borderBottomWidth: 3, borderColor: selected ? colors.accent : 'transparent' }}>
                <Text style={[s.strong, !selected && { color: colors.muted }]}>
                  {title}{label === 'History' && entries.length ? ' · ' + entries.length : ''}
                </Text>
              </Tap>
            })}
          </View>
        </View>
        <ScrollView key={tab} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 16 }}>
          {tab === 'Link' && link && <LinkExercise exercise={exercise} link={link} />}
          {tab === 'History' && <History entries={entries} />}
          {tab === 'Overview' && item && <>
            {item.video && <Demo {...item} />}
            <Muscles {...item} />
            {item.cues && <View style={{ gap: 8 }}>
              <Text style={s.label}>Technique</Text>
              {item.cues.map((cue, i) => <View key={cue} style={[s.row, { alignItems: 'baseline' }]}>
                <Text style={s.label}>0{i + 1}</Text>
                <Text style={[s.body, s.grow, { fontSize: 15, lineHeight: 21 }]}>{cue}</Text>
              </View>)}
            </View>}
          </>}
        </ScrollView>
        {tab !== 'Link' && <a href={'https://www.youtube.com/results?search_query=' + encodeURIComponent(title + ' proper form tutorial')}
          target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none' }}>
          <View style={[s.row, { justifyContent: 'center', borderTopWidth: 1, borderColor: colors.line, minHeight: 58 }]}>
            <Icon name="youtube" size={21} />
            <Text style={s.strong}>Search YouTube tutorials</Text>
            <Icon name="external-link" size={16} color={colors.muted} />
          </View>
        </a>}
      </View>
    </View>
  </Modal>
}
