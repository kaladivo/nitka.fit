import { copyFileSync, cpSync, rmSync } from 'node:fs'

rmSync('public/sync', { recursive: true, force: true })
cpSync('../sync/dist', 'public/sync', { recursive: true })
// Vercel excludes Expo's default assets/node_modules path from static deployments.
copyFileSync('node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/Feather.ttf', 'src/Feather.ttf')
const fonts = {
  'inter': '@fontsource-variable/inter/files/inter-latin-wght-normal',
  'dm-mono': '@fontsource/dm-mono/files/dm-mono-latin-400-normal',
  'barlow-600': '@fontsource/barlow-condensed/files/barlow-condensed-latin-600-normal',
  'barlow-700': '@fontsource/barlow-condensed/files/barlow-condensed-latin-700-normal',
}
for (const [file, source] of Object.entries(fonts)) {
  copyFileSync('node_modules/' + source + '.woff2', 'public/' + file + '.woff2')
}
