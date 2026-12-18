import { useContext, useState } from 'react'
import { Text, View } from 'react-native'
import { colors, Field, Icon, Page, styles as s, Tap } from '../ui'
import { ExerciseLink, ShowExercise } from './Details'
import { search, type Movement } from '../../../shared/exercises'
import { alternatives, type ExerciseRef } from './library'

function Result({ item, select }: { item: Movement; select?: (item: Movement) => void }) {
  const show = useContext(ShowExercise)
  return <View style={[s.row, s.rule]}>
    <Tap label={item.name} onPress={() => select ? select(item) : show({ name: item.name, exerciseId: item.id })}
      style={{ ...s.row, ...s.grow, minHeight: 58, paddingVertical: 9 }}>
      <View style={s.grow}>
        <Text style={s.strong}>{item.name}</Text>
        <Text style={s.detail}>{[...item.primary, ...item.equipment].join(' · ')}</Text>
      </View>
      {!select && item.video && <Icon name="play-circle" size={18} color={colors.muted} />}
      {!select && <Icon name="chevron-right" size={16} color={colors.muted} />}
    </Tap>
    {select && <ExerciseLink name={item.name} exerciseId={item.id} video={!!item.video} />}
  </View>
}

export function ExerciseField({ label = 'Exercise name', value, onChange, replacing }: {
  label?: string; value: string; onChange: (value: string, exerciseId?: string) => void; replacing?: ExerciseRef
}) {
  const [editing, setEditing] = useState(false)
  const suggest = replacing && !value.trim()
  const results = suggest ? alternatives(replacing)
    : editing && value.trim() ? search(value).slice(0, 4) : []
  return <View>
    <Field label={label} accessibilityLabel="Exercise name" placeholder="Bench press" value={value}
      onChangeText={text => { setEditing(true); onChange(text) }}
      onSubmitEditing={() => setEditing(false)} />
    {results.length > 0 && <View>
      {suggest && <Text style={[s.label, { marginTop: 16 }]}>Same primary muscle</Text>}
      {results.map(item => <Result key={item.id} item={item} select={movement => {
        setEditing(false)
        onChange(movement.name, movement.id)
      }} />)}
      {!suggest && <Tap onPress={() => setEditing(false)} style={{ ...s.row, minHeight: 44 }}>
        <Icon name="check" size={16} />
        <Text style={[s.detail, s.grow]}>Keep “{value.trim()}”</Text>
      </Tap>}
    </View>}
  </View>
}

export function ExerciseLibrary({ close }: { close: () => void }) {
  const [query, setQuery] = useState('')
  const [videos, setVideos] = useState(false)
  const [limit, setLimit] = useState(30)
  const results = search(query, videos)
  return <Page title="Exercise library" label="Record" onBack={close}>
    <Field label="Search" value={query} placeholder="Exercise, muscle or equipment"
      onChangeText={value => { setQuery(value); setLimit(30) }} />
    <View>
      <View style={[s.spread, s.rule]}>
        <Text style={s.label}>{results.length} {results.length === 1 ? 'exercise' : 'exercises'}</Text>
        <Tap selected={videos} style={{ ...s.row, minHeight: 44, gap: 7 }}
          onPress={() => { setVideos(!videos); setLimit(30) }}>
          <Icon name={videos ? 'check-square' : 'square'} size={17} />
          <Text style={s.strong}>With video</Text>
        </Tap>
      </View>
      {results.slice(0, limit).map(item => <Result key={item.id} item={item} />)}
      {!results.length && <Text style={[s.detail, { paddingTop: 16 }]}>No matches. You can still add a custom exercise to your plan.</Text>}
      {results.length > limit && <Tap onPress={() => setLimit(limit + 30)} style={s.touch}>
        <Text style={s.strong}>Show more</Text>
      </Tap>}
    </View>
  </Page>
}
