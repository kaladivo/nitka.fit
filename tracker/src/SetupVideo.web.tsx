import { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'
import { colors, Icon, styles, Tap } from './ui'

export default function SetupVideo() {
  const ref = useRef<HTMLVideoElement>(null)
  const [failed, setFailed] = useState(false)
  const [playing, setPlaying] = useState(false)
  const wantsPlayback = useRef(false)

  function play(video: HTMLVideoElement) {
    video.play().catch(() => setPlaying(!video.paused))
  }

  useEffect(() => {
    const video = ref.current
    if (!video) return
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let visible = false
    const sync = () => {
      if (visible && !document.hidden && wantsPlayback.current) play(video)
      else video.pause()
    }
    const updateMotion = () => {
      wantsPlayback.current = !motion.matches
      sync()
    }
    updateMotion()
    const observer = new IntersectionObserver(entries => {
      visible = entries[entries.length - 1].isIntersecting
      sync()
    })
    observer.observe(video)
    motion.addEventListener('change', updateMotion)
    document.addEventListener('visibilitychange', sync)
    return () => {
      observer.disconnect()
      motion.removeEventListener('change', updateMotion)
      document.removeEventListener('visibilitychange', sync)
      video.pause()
    }
  }, [failed])

  function toggle() {
    const video = ref.current
    if (!video) return
    wantsPlayback.current = video.paused
    if (video.paused) play(video)
    else video.pause()
  }

  if (failed || typeof IntersectionObserver === 'undefined' || typeof window.matchMedia !== 'function') return null
  return <View style={{ overflow: 'hidden', borderRadius: 13, backgroundColor: colors.ink }}>
    <video ref={ref} aria-label="How to connect Nitka to ChatGPT" muted loop playsInline preload="none"
      src="/setup.mp4" poster="/setup-poster.webp" style={{ width: '100%', aspectRatio: '4 / 3' }}
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => setFailed(true)} />
    <Tap label={playing ? 'Pause setup video' : 'Play setup video'} onPress={toggle}
      style={{ ...styles.touch, position: 'absolute', top: 4, right: 4, width: 44, borderRadius: 22 }}>
      <View style={{ alignItems: 'center', justifyContent: 'center', width: 32, height: 32, borderRadius: 16, backgroundColor: colors.bg }}>
        <Icon name={playing ? 'pause' : 'play'} size={16} />
      </View>
    </Tap>
  </View>
}
