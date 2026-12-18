import { createHash } from 'node:crypto'
import { copyFileSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { version } from '../../skill/plugin.json'

// A tab can receive HTML just before another tab activates an update.
const html = readFileSync('dist/index.html', 'utf8')
const bundle = html.match(/src="(\/_expo\/static\/js\/web\/index-[a-f0-9]{32}\.js)"/)?.[1]
if (!bundle) throw new Error('Missing Expo web entry')
renameSync('dist' + bundle, 'dist/tracker.js')
writeFileSync('dist/index.html', html.replace(bundle, '/tracker.js'))

const urls = [...new Bun.Glob('**/*').scanSync({cwd:'dist', onlyFiles:true})]
  .filter(path => !path.startsWith('exercises/') && !path.endsWith('.map') && path !== 'sw.js' && path !== 'share.png' && path !== 'approve.html')
  .sort().map(path => '/' + path)
const worker = readFileSync('scripts/worker.js', 'utf8')
const hash = createHash('sha256').update(worker)
for (const url of urls) hash.update(url).update(readFileSync('dist' + url))
const cache = 'nitka-' + hash.digest('hex').slice(0, 16)
writeFileSync('dist/sw.js', 'const cacheName = ' + JSON.stringify(cache) +
  '\nconst urls = ' + JSON.stringify(urls) + '\n' + worker)
copyFileSync('dist/nitka-plugin.zip', `dist/nitka-plugin-${version}.zip`)

// Previously installed workers serve /connect and /tracker.js from their offline cache.
writeFileSync('dist/approve.html', html.replace(bundle, '/approve.js').replace('/sync/index.js', '/sync/approve.js'))
