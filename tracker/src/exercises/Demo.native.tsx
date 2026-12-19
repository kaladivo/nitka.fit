import { useEvent } from 'expo'
import { useVideoPlayer, VideoView } from 'expo-video'
import { useEffect } from 'react'
import { AccessibilityInfo, Text, View } from 'react-native'
import type { Movement } from '../../../shared/exercises'
import { styles } from '../ui'

export default function Demo({ video, name }: Movement) {
  const player = useVideoPlayer('https://app.nitka.fit/exercises/' + video + '.mp4', video => {
    video.loop = true
    video.muted = true
  })
  useEffect(() => {
    let active = true
    void AccessibilityInfo.isReduceMotionEnabled().then(reduced => {
      if (active && !reduced) player.play()
    })
    return () => { active = false }
  }, [player])
  const { status } = useEvent(player, 'statusChange', { status: player.status })
  if (status === 'error') return <Text style={styles.detail}>Demo unavailable. Reopen when online to try again.</Text>
  return <View style={{ overflow: 'hidden', borderRadius: 12, backgroundColor: 'black' }}>
    <VideoView player={player} accessibilityLabel={name + ' demonstration'} nativeControls
      style={{ width: '100%', aspectRatio: 16 / 9 }} />
  </View>
}
