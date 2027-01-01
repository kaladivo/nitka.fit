import { useRef, useState, type ComponentRef, type ReactNode } from 'react'
import { Modal, ScrollView, Text, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native'
import type { Activity, FitnessRecord, Session } from '../../../shared/types'
import { Action, colors, Icon, styles as s, Tap, useDesktop } from '../ui'
import { clock, running, toggleTimer, type LiveSession, type SetEntry } from './model'

export interface Controls {
  activity: Activity
  session: LiveSession
  record: FitnessRecord
  save: (session: Session, cue?: 'set' | 'pause') => void
  edit: (item: SetEntry) => void
  onClose: () => void
  meditated?: number
  elapsed: number
  finish: () => void
  discard: () => void
  cancel?: boolean
  confirm: () => void
  back: () => void
}

export function CancelSession({ controls }: { controls: Controls }) {
  const { cancel, confirm, back } = controls
  return <>
    <Tap label="Cancel session" onPress={confirm} style={{ ...s.row, ...s.touch, gap: 7 }}>
      <Icon name="trash-2" size={18} color={colors.warning} />
      <Text style={[s.strong, { color: colors.warning }]}>Cancel session</Text>
    </Tap>
    {cancel && <Modal transparent accessibilityLabel="Discard session?" onRequestClose={back}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,.4)', justifyContent: 'center', padding: 18 }}>
        <View style={{ width: '100%', maxWidth: 420, alignSelf: 'center', backgroundColor: colors.bg, borderRadius: 16, padding: 22, gap: 16 }}>
          <Text accessibilityRole="header" style={s.heading}>Discard session?</Text>
          <Text style={s.body}>This removes the session and its progress from all synced devices. Your plan stays the same.</Text>
          <Action title="Keep session" onPress={back} />
          <Action title="Discard session" tone="outline" icon="trash-2" onPress={controls.discard} />
        </View>
      </View>
    </Modal>}
  </>
}

const sidebarPadding = 38

// Scrolls just enough to keep a row and the one after it clear of the header and the dock, also when the dock grows.
export function useReveal() {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null)
  const [props] = useState(() => {
    let offset = 0
    let row: ComponentRef<typeof View> | null = null
    const show = () => requestAnimationFrame(() => {
      const view = scroll.current?.getNativeScrollRef?.() ?? scroll.current as unknown as ComponentRef<typeof View> | null
      view?.measureInWindow((_x, top, _width, height) => row?.measureInWindow((_rowX, y, _rowWidth, rowHeight) => {
        const margin = rowHeight + 8
        const below = y + rowHeight + margin - top - height
        const above = top + margin - y
        const by = below > 0 ? below : above > 0 ? -above : 0
        if (by) scroll.current?.scrollTo({ y: Math.max(0, offset + by), animated: true })
      }))
    })
    return {
      onLayout: show,
      onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => { offset = event.nativeEvent.contentOffset.y },
      reveal(next: ComponentRef<typeof View> | null) {
        row = next
        show()
      },
    }
  })
  return { scroll, ...props }
}
export type Reveal = ReturnType<typeof useReveal>

export function Frame({ controls, holding, children, nav, action, sidebar, reveal, timer = false }: {
  controls: Controls; holding?: boolean; children: ReactNode; nav?: ReactNode; action?: ReactNode; sidebar?: ReactNode; reveal?: Reveal; timer?: boolean
}) {
  const { session, onClose, save, elapsed, finish } = controls
  const desktop = useDesktop()
  const active = running(session)
  const { width, height } = useWindowDimensions()
  const compact = height <= 700 && (desktop ? !timer : !!action)
  const toggle = () => save(toggleTimer(session), active ? 'pause' : undefined)
  const button = active && action ? action : <Action title={active ? 'Pause' : 'Resume'} icon={active ? 'pause' : 'play'} onPress={toggle} />
  return <View style={[{ flex: 1, paddingHorizontal: 22, paddingVertical: compact ? 12 : 20 },
    desktop && { width: '100%', maxWidth: 1160, alignSelf: 'center', paddingHorizontal: 40 }]}>
    <View style={[s.spread, s.rule, { paddingBottom: 10 }]}>
      <View style={[s.row, !desktop && { gap: 2 }]}>
        <Tap label="Minimize session" onPress={onClose} style={{ ...s.touch, marginLeft: -9 }}>
          <Icon name={desktop ? 'arrow-left' : 'chevron-down'} size={25} />
        </Tap>
        <View style={[s.row, { gap: 7 }]}>
          <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: active ? colors.accent : colors.muted }} />
          <Text style={[s.label, { color: colors.ink }]}>{active ? 'Live' : 'Paused'}{action && (width < 360 ? '\n' : '  ') + clock(elapsed)}</Text>
        </View>
      </View>
      <View style={[s.row, { gap: desktop ? 24 : 4 }]}>
        {desktop && <CancelSession controls={controls} />}
        {action && active && <Tap label="Pause" onPress={toggle} style={{ ...s.row, ...s.touch, gap: 6 }}>
          <Icon name="pause" size={19} />
          {desktop && <Text style={s.strong}>Pause</Text>}
        </Tap>}
        {(!timer || !action || !active) && <Tap label="Finish" disabled={holding} onPress={finish} style={s.touch}><Text style={s.strong}>Finish</Text></Tap>}
      </View>
    </View>
    <View style={[s.grow, desktop && { flexDirection: 'row', gap: 42, marginTop: compact ? 18 : 32 }]}>
      <View style={s.grow}>
        {nav}
        <ScrollView ref={reveal?.scroll} scrollEventThrottle={32} onScroll={reveal?.onScroll} onLayout={reveal?.onLayout}
          keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={desktop || !timer} style={s.grow}
          contentContainerStyle={[{ flexGrow: 1, paddingVertical: compact ? 12 : 22, gap: compact ? 14 : 20 },
            !desktop && !timer && { paddingBottom: 28, gap: 12 }, !!nav && { paddingTop: 8 },
            desktop && { paddingVertical: 6, paddingHorizontal: 4, justifyContent: timer ? 'center' : 'flex-start', gap: compact ? 18 : 28 },
            desktop && !sidebar && { width: '100%', maxWidth: 740, alignSelf: 'center' }]}>
          {children}
          {desktop && timer && <View style={{ width: 280, alignSelf: sidebar ? 'flex-start' : 'center' }}>{button}</View>}
        </ScrollView>
        {(!desktop || !timer) && <View style={[{ paddingTop: 10 }, !timer && !desktop && { borderTopWidth: 1, borderTopColor: colors.line }, desktop && { paddingHorizontal: 4 },
          desktop && !sidebar && { width: 280, alignSelf: 'center' }]}>{button}</View>}
      </View>
      {desktop && sidebar && <ScrollView keyboardShouldPersistTaps="handled"
        style={{ flexGrow: 0, width: '40%', borderLeftWidth: 1, borderLeftColor: colors.line }}
        contentContainerStyle={{ flexGrow: 1, gap: 22, paddingLeft: sidebarPadding, paddingRight: 8, paddingVertical: 6 }}>
        {sidebar}
      </ScrollView>}
    </View>
  </View>
}

export function Progress({ ratio }: { ratio: number }) {
  return <View style={{ height: 3, backgroundColor: colors.line }}>
    <View style={{ height: 3, width: `${Math.min(1, ratio) * 100}%`, backgroundColor: colors.accent }} />
  </View>
}

export function Scale({ ratio, left, right, action, children }: {
  ratio: number; left?: string; right: string; action?: ReactNode; children?: ReactNode
}) {
  const index = Math.floor(Math.min(1, ratio) * 50)
  const scale = action ? 0.5 : 1
  const spacing = useWindowDimensions().width < 360 ? 6 : 12
  return <View style={{ gap: action ? 0 : 8 }}>
    <View accessibilityRole="progressbar" accessibilityLabel={left ? left + ', ' + right : right}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round(ratio * 100))}
      style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', height: 28 * scale }}>
      {children ?? Array.from({ length: 51 }, (_, i) => <View key={i} style={{
        width: index === i ? 3 : 2, height: (i === index ? 28 : i % 5 ? 10 : 20) * scale,
        backgroundColor: i <= index ? colors.accent : i % 5 ? colors.line : colors.muted,
      }} />)}
    </View>
    <View style={[s.spread, !!action && { gap: spacing }]}>
      {action}
      {!!left && <Text aria-hidden style={[s.label, { flexShrink: 1 }, !!action && { marginLeft: 'auto', textAlign: 'right',
        borderRightWidth: 1, borderRightColor: colors.line, paddingRight: spacing }]}>{left}</Text>}
      <Text aria-hidden style={[s.label, { color: colors.ink, flexShrink: 0 }, !left && { marginLeft: 'auto' }]}>{right}</Text>
    </View>
  </View>
}
