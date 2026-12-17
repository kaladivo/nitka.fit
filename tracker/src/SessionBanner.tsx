import { useEffect, useState } from 'react'
import { Text, View } from 'react-native'
import { clock, running, seconds } from './live/model'
import { type Entry, nameOf, type OngoingEntry } from './record'
import { colors, Icon, styles, Tap, useDesktop } from './ui'

export default function SessionBanner({ sessions, open }: { sessions: OngoingEntry[]; open: (item: Entry) => void }) {
  const desktop = useDesktop()
  const [selected, select] = useState<string>()
  const index = Math.max(0, sessions.findIndex(item => item.session.id === selected))
  const item = sessions[index]
  const active = running(item.session)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!active) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [active, item.session.id])

  const name = nameOf(item.activity)
  const action = active ? 'Resume' : 'Open'
  const multiple = sessions.length > 1
  const status = active ? 'Live' : 'Paused'
  const time = clock(seconds(item.session, now))
  return <View style={{ backgroundColor: colors.ink }}>
    <View style={{ ...styles.row, width: '100%', maxWidth: 1340, alignSelf: 'center', paddingHorizontal: desktop ? 40 : 20 }}>
      <Tap label={`${action} ${name}, ${status}, ${time}`} onPress={() => open(item)}
        style={{ ...styles.row, ...styles.grow, minHeight: 66, paddingVertical: 10 }}>
        <View style={[styles.grow, { gap: 2 }]}>
          <Text numberOfLines={1} style={[styles.strong, { color: colors.bg, fontSize: 17 }]}>{name}</Text>
          <View style={[styles.row, { gap: 7 }]}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: active ? colors.accent : colors.line }} />
            <Text style={[styles.label, { color: colors.line }]}>{status} · {time}</Text>
          </View>
        </View>
        <View style={[styles.row, { backgroundColor: colors.accent, paddingHorizontal: 13, height: 38, borderRadius: 9, gap: 7 }]}>
          <Text style={styles.strong}>{action}</Text>
          {(!multiple || desktop) && <Icon name="arrow-up-right" size={17} />}
        </View>
      </Tap>
      {multiple && <Tap label={`Next session, ${index + 1} of ${sessions.length}`}
        onPress={() => select(sessions[(index + 1) % sessions.length].session.id)}
        style={{ ...styles.row, ...styles.touch, gap: 3 }}>
        <Text style={[styles.label, { color: colors.bg }]}>{index + 1}/{sessions.length}</Text>
        <Icon name="chevron-right" size={16} color={colors.bg} />
      </Tap>}
    </View>
  </View>
}
