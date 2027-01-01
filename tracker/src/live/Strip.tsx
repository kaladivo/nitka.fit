import { useEffect, useRef, type ComponentRef } from 'react'
import { ScrollView, Text, View } from 'react-native'
import { colors, Icon, styles as s, Tap } from '../ui'
import { exerciseGroups, type Step } from './model'

const pill = { ...s.row, height: 44, gap: 6, borderRadius: 22, paddingHorizontal: 13, borderWidth: 1, borderColor: colors.line } as const

export function Strip({ list, active, select, openList, add }: {
  list: Step[]; active?: Step; select: (step: Step) => void; openList: () => void; add: () => void
}) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null)
  const offsets = useRef<Record<string, number>>({})
  const groups = useRef<Record<string, number>>({})
  const reveal = () => {
    if (!active) return
    const x = groups.current[active.slot] + offsets.current[active.slot]
    if (Number.isFinite(x)) scroll.current?.scrollTo({ x: Math.max(0, x - 60), animated: true })
  }
  useEffect(reveal, [active?.slot])
  const chip = (step: Step) => {
    const current = step.slot === active?.slot
    const complete = !step.pending.length
    return <Tap key={step.slot} label={step.name + ', ' + step.done + ' of ' + step.sets + (step.sets === 1 ? ' set' : ' sets')} selected={current} onPress={() => select(step)}
      style={{ ...pill, ...current && { backgroundColor: colors.ink, borderColor: colors.ink } }}>
      {complete && <Icon name="check" size={15} color={current ? colors.bg : colors.muted} />}
      <Text numberOfLines={1} style={[s.strong, { fontSize: 14, maxWidth: 130, color: current ? colors.bg : complete ? colors.muted : colors.ink }]}>{step.name}</Text>
      {!complete && <Text style={[s.label, { letterSpacing: 0, color: current ? colors.line : colors.muted }]}>{step.done}/{step.sets}</Text>}
    </Tap>
  }
  return <View style={[s.row, { gap: 8, marginRight: -22, paddingVertical: 8 }]}>
    <Tap label="All exercises" onPress={openList} style={s.touch}><Icon name="list" size={22} /></Tap>
    <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={s.grow}
      contentContainerStyle={{ gap: 7, alignItems: 'center', paddingRight: 22, minHeight: 44 }}>
      {exerciseGroups(list).map(group => <View key={group[0].slot} style={{ flexDirection: 'row', alignItems: 'center' }} onLayout={event => {
        for (const step of group) groups.current[step.slot] = event.nativeEvent.layout.x
        if (group.some(step => step.slot === active?.slot)) reveal()
      }}>
        {group.map((step, i) => <View key={step.slot} style={{ flexDirection: 'row', alignItems: 'center' }} onLayout={event => {
          offsets.current[step.slot] = event.nativeEvent.layout.x
          if (step.slot === active?.slot) reveal()
        }}>
          {i > 0 && <View style={{ width: 10, height: 2, backgroundColor: colors.muted }} />}
          {chip(step)}
        </View>)}
      </View>)}
      <Tap label="Add exercise" onPress={add} style={{ ...pill, width: 44, paddingHorizontal: 0, justifyContent: 'center' }}><Icon name="plus" size={18} /></Tap>
    </ScrollView>
  </View>
}
