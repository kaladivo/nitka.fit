import { installPolyfills } from '@evolu/react-native/polyfills'
import { randomUUID } from 'expo-crypto'

installPolyfills()
if (!crypto.randomUUID) Object.defineProperty(crypto, 'randomUUID', { value: randomUUID })
