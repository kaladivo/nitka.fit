import { SafeAreaProvider } from 'react-native-safe-area-context'
import App from './App'
import DeleteProfile from './DeleteProfile'

const Screen = ['/delete-profile', '/delete-profile/'].includes(window.location.pathname) ? DeleteProfile : App

export default function Root() {
  return <SafeAreaProvider><Screen /></SafeAreaProvider>
}
