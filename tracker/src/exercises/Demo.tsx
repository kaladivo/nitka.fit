import { useRef, useState } from 'react'
import { Text, View } from 'react-native'
import type { Movement } from '../../../shared/exercises'
import { colors, Icon, styles as s, Tap } from '../ui'

export default function Demo({ video, name }: Movement) {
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
