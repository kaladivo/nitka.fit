import { copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { createHash } from 'node:crypto'
import { zipSync, strToU8 } from 'fflate'
import { docs, home, notice, page, support, version, viewer } from './pages'
import { exerciseVideos } from '../scripts/exercise-videos.ts'
import { library } from '../shared/exercises'
import { catalogGuide, catalogJSON, exerciseIndex, exercisePage } from './exercises'

const source = '../protocol'
const out = 'dist'
await rm(out, { recursive: true, force: true })
async function write(path: string, value: string | Uint8Array) {
  const file = join(out, path)
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, value)
}

const files = new Map<string, string>()
const directories = new Set<string>()
for (const path of (await readdir(source, { recursive: true })).sort()) {
  if (!/\.(md|json)$/.test(path)) continue
  const content = await readFile(join(source, path), 'utf8')
  files.set(path, content)
  await write('protocol/' + path, content)
  for (let dir = dirname(path); dir !== '.'; dir = dirname(dir)) directories.add(dir)
}
const { pages, index } = docs(files)
for (const [url, html] of pages) await write(url + 'index.html', html)
for (const dir of directories) {
  const links = [...files.keys()].filter(file => file.startsWith(dir + '/'))
    .map(file => `<li><a href="/protocol/${file}">${relative(dir, file)}</a></li>`).join('')
  await write('protocol/' + dir + '/index.html', page(dir,
    `<article><h1>${dir}</h1><ul>${links}</ul></article>`, '/protocol/' + dir + '/'))
}
await write('protocol/' + version + '/README.md', index)
await write('llms.txt', index)
await write('index.html', home)
await write('explore/index.html', viewer)
await write('exercises/index.html', exerciseIndex)
await write('exercises/v1/exercises.json', catalogJSON)
await write('exercises/v1/index.md', catalogGuide)
await exerciseVideos('.cache/exercises')
await mkdir(out + '/exercises/videos', { recursive: true })
for (const item of library) {
  await write('exercises/' + item.id + '/index.html', exercisePage(item))
  if (item.video) await copyFile('.cache/exercises/' + item.video + '.mp4', out + '/exercises/videos/' + item.video + '.mp4')
}
await copyFile('exercises.css', out + '/exercises.css')
await write('support/index.html', support)
for (const slug of ['privacy', 'terms'] as const) {
  const markdown = await readFile('../legal/' + slug + '.md', 'utf8')
  await write(slug + '/index.html', notice(slug, markdown))
}

const mark = (await readFile('../assets/brand/split-protocol.svg', 'utf8')).replaceAll('#181a1b', '#f5f5ee')
const silhouette = mark.match(/<path.*?\/>/)![0]
await write('mark.svg', mark)
await write('split.svg', (await readFile('split.svg', 'utf8')).replace('<!-- mark -->', silhouette))
await write('favicon.svg', `<svg xmlns="http://www.w3.org/2000/svg" width="136" height="136" viewBox="-13 -13 136 136">
  <rect x="-13" y="-13" width="136" height="136" rx="29" fill="#191b1c"/>
  ${silhouette}
</svg>`)
const icons = ['favicon.ico', 'favicon.png', 'apple-touch-icon.png']
for (const icon of icons) await copyFile('icons/' + icon, out + '/' + icon)
const fonts = {
  inter: '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
  barlow: '@fontsource/barlow-condensed/files/barlow-condensed-latin-700-normal.woff2',
  mono: '@fontsource/dm-mono/files/dm-mono-latin-400-normal.woff2',
}
for (const [name, path] of Object.entries(fonts)) {
  await copyFile('node_modules/' + path, out + '/' + name + '.woff2')
  await copyFile('node_modules/' + path.split('/files/')[0] + '/LICENSE', out + '/' + name + '-license.txt')
}
await copyFile('style.css', out + '/style.css')
await copyFile('share.png', out + '/share.png')

const prefix = version + '/examples/'
const example = [...files].filter(([path]) => path.startsWith(prefix))
  .map(([path, content]) => ({ path: path.slice(prefix.length), content }))
await write('example.zip', zipSync(Object.fromEntries(example.map(({path, content}) => [path, strToU8(content)]))))
const result = await Bun.build({
  entrypoints: ['viewer.tsx', 'search.ts'], target: 'browser', outdir: out, minify: true,
  define: { EXAMPLE_FILES: JSON.stringify(example) }
})
if (!result.success) throw new AggregateError(result.logs, 'Site bundle failed')

await write('offline.js', `if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {})`)
const assets = ['/','/explore/','/support/','/privacy/','/terms/','/style.css','/viewer.js','/offline.js','/split.svg','/mark.svg','/example.zip',
  '/favicon.svg', ...icons.map(icon => '/' + icon),
  ...Object.keys(fonts).map(font => '/' + font + '.woff2')]
const hash = createHash('sha256')
for (const url of assets) hash.update(await readFile(join(out, url, url.endsWith('/') ? 'index.html' : '')))
await write('sw.js', `const CACHE = "nitka-viewer-${hash.digest('hex').slice(0, 12)}"
const ASSETS = ${JSON.stringify(assets)}
` + await readFile('sw.js', 'utf8'))
