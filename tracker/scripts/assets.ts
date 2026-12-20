import { execFileSync } from 'node:child_process'
import { copyFileSync, cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { exerciseVideos } from '../../scripts/exercise-videos'

const terms = readFileSync('../legal/terms.md', 'utf8')
const privacy = readFileSync('../legal/privacy.md', 'utf8')
const revision = createHash('sha256').update(JSON.stringify([terms, privacy])).digest('hex')
writeFileSync('src/notices.json', JSON.stringify({ terms, privacy, revision }))

// Vercel excludes Expo's default assets/node_modules path from static deployments.
copyFileSync('node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/Feather.ttf', 'src/Feather.ttf')
if (process.argv.includes('--native')) process.exit(0)

execFileSync('bun', ['run', 'build'], { cwd: '../sync', stdio: 'inherit' })
execFileSync('python3', ['../skill/build.py'], { stdio: 'inherit' })
copyFileSync('../skill/dist/nitka-plugin.zip', 'public/nitka-plugin.zip')
rmSync('public/sync', { recursive: true, force: true })
cpSync('../sync/dist', 'public/sync', { recursive: true })
const fonts = {
  'inter': '@fontsource-variable/inter/files/inter-latin-wght-normal',
  'dm-mono': '@fontsource/dm-mono/files/dm-mono-latin-400-normal',
  'barlow-600': '@fontsource/barlow-condensed/files/barlow-condensed-latin-600-normal',
  'barlow-700': '@fontsource/barlow-condensed/files/barlow-condensed-latin-700-normal',
}
for (const [file, source] of Object.entries(fonts)) {
  copyFileSync('node_modules/' + source + '.woff2', 'public/' + file + '.woff2')
}

copyFileSync('node_modules/react-muscle-highlighter/LICENSE', 'public/muscle-map-license.txt')
await exerciseVideos('public/exercises')
