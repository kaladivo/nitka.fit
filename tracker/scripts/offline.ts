import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

const urls = [...new Bun.Glob('**/*').scanSync({cwd:'dist', onlyFiles:true})]
  .filter(path => !path.endsWith('.map') && !path.endsWith('.mp4') && path !== 'sw.js' && path !== 'share.png')
  .sort().map(path => '/' + path)
const worker = readFileSync('scripts/worker.js', 'utf8')
const hash = createHash('sha256').update(worker)
for (const url of urls) hash.update(url).update(readFileSync('dist' + url))
const cache = 'nitka-' + hash.digest('hex').slice(0, 16)
writeFileSync('dist/sw.js', 'const cacheName = ' + JSON.stringify(cache) +
  '\nconst urls = ' + JSON.stringify(urls) + '\n' + worker)
