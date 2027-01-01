import { Text, View } from 'react-native'
import { colors, fonts, Icon, styles as s, Tap } from '../ui'
import { bars, loadable, nudge, platesPerSide, press, readField, stepSize, validField, type Entry } from './entry'

const gap = 7
const height = 50

function Key({ label, onPress, children, tone = 'light', disabled }: {
  label: string; onPress: () => void; children: React.ReactNode; tone?: 'light' | 'quiet' | 'accent'; disabled?: boolean
}) {
  return <Tap label={label} onPress={onPress} disabled={disabled} style={{ flex: 1, height, borderRadius: 11, alignItems: 'center',
    justifyContent: 'center', backgroundColor: { light: colors.paper, quiet: 'transparent', accent: colors.accent }[tone],
    borderWidth: tone === 'quiet' ? 1 : 0, borderColor: colors.line }}>
    {children}
  </Tap>
}

export function Keypad({ entry, change, bar, setBar, next, done, log }: {
  entry: Entry; change: (entry: Entry) => void; bar?: number; setBar: (bar: number) => void
  next?: () => void; done: () => void; log?: () => void
}) {
  const { field, hand } = entry
  const step = stepSize(field, hand)
  const digit = { fontFamily: fonts.display, fontWeight: '600', fontSize: 29, lineHeight: 34, color: colors.ink } as const
  const number = (key: string) => <Key key={key} label={key} onPress={() => change(press(entry, key))}><Text style={digit}>{key}</Text></Key>
  const total = readField('load', entry.text)
  const side = field === 'load' && !hand && bar ? platesPerSide(total, bar) : undefined
  const nearest = field === 'load' && !hand && !!bar && !side && total > bar ? loadable(total, bar) : []
  const valid = validField(field, entry.text)
  const nextBar = () => setBar(bars[(bars.indexOf(bar!) + 1) % bars.length])
  return <View style={{ gap }}>
    <View style={[s.spread, { minHeight: 44 }]}>
      <View style={s.grow}>
        {nearest.length > 0 ? <View style={[s.row, { gap }]}>
          <Text style={s.detail}>Nearest</Text>
          {nearest.map(load => <Tap key={load} label={'Use ' + load + ' kg'} onPress={() => change({ ...entry, text: String(load), fresh: true })}
            style={{ ...s.touch, paddingHorizontal: 9, borderWidth: 1, borderColor: colors.line, borderRadius: 10 }}><Text style={s.strong}>{load}</Text></Tap>)}
        </View> : field === 'load' && !hand && !!bar && <Tap label={`Change bar weight, ${bar} kg bar`} onPress={nextBar}
          style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text numberOfLines={1} style={s.strong}>{!entry.text ? 'Bar weight' : !side ? 'Below bar weight' : side.length ? side.join(' + ') + ' per side' : 'Empty bar'}</Text>
          <Text style={[s.detail, { fontSize: 12, lineHeight: 15 }]}>{bar} kg bar · Tap to change</Text>
        </Tap>}
        {field === 'time' && <Text style={s.detail}>Minutes and seconds</Text>}
      </View>
      {field === 'load' && <Tap label="Per hand" selected={hand} onPress={() => change({ ...entry, hand: !hand })} style={{ ...s.row, ...s.touch, gap: 7 }}>
        <Icon name={hand ? 'check-square' : 'square'} size={18} color={hand ? colors.ink : colors.muted} />
        <Text style={s.body}>Per hand</Text>
      </Tap>}
      <Tap label="Close keypad" onPress={done} style={{ ...s.touch, marginRight: -6 }}><Icon name="chevron-down" /></Tap>
    </View>
    <View style={{ flexDirection: 'row', gap }}>
      <View style={{ flex: 3, gap }}>
        {[['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9']].map(row => <View key={row[0]} style={{ flexDirection: 'row', gap }}>{row.map(number)}</View>)}
        <View style={{ flexDirection: 'row', gap }}>
          {field === 'load' ? <Key label="Decimal point" onPress={() => change(press(entry, '.'))}><Text style={digit}>.</Text></Key> : <View style={s.grow} />}
          {number('0')}
          <Key label="Delete" tone="quiet" onPress={() => change(press(entry, 'back'))}><Icon name="delete" /></Key>
        </View>
      </View>
      <View style={{ flex: 1.15, gap }}>
        {[step, -step].map(by => <Key key={by} tone="quiet" label={(by > 0 ? 'Add ' : 'Subtract ') + step} onPress={() => change(nudge(entry, by))}>
          <Text style={s.strong}>{by > 0 ? '+' : '−'}{step}</Text>
        </Key>)}
        {next ? <Key label="Next field" tone="quiet" disabled={!valid} onPress={next}><Text style={s.strong}>Next</Text></Key> : <View style={{ height }} />}
        {log ? <Key label="Log this set" tone="accent" disabled={!valid} onPress={log}><Icon name="check" size={25} /></Key>
          : <Key label="Done" tone="accent" disabled={!valid} onPress={done}><Text style={s.strong}>Done</Text></Key>}
      </View>
    </View>
  </View>
}
