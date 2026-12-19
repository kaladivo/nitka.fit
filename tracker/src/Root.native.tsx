import './bootstrap.native'
import { KeyboardAvoidingView, StatusBar } from 'react-native'
import { SafeAreaProvider, SafeAreaView, initialWindowMetrics } from 'react-native-safe-area-context'
import App from './App'
import { colors } from './ui'

export default function Root() {
  return <SafeAreaProvider initialMetrics={initialWindowMetrics}>
    <StatusBar barStyle="dark-content" />
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <App />
      </KeyboardAvoidingView>
    </SafeAreaView>
  </SafeAreaProvider>
}
