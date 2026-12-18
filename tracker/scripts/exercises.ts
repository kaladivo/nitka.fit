import { copyFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import catalog from '../src/exercises/catalog.json'

const revision = '45796889bedfdbba27faa306313522cc28f074d7'
const folder = 'public/exercises'
const videos = catalog.filter(item => item.video)

export async function exerciseVideos() {
  copyFileSync('node_modules/react-muscle-highlighter/LICENSE', 'public/muscle-map-license.txt')
  let files: Map<string, File> | undefined
  for (const { video, sha256 } of videos) {
    const target = Bun.file(folder + '/' + video + '.mp4')
    if (await target.exists() && await digest(target) === sha256) continue
    if (!files) {
      const response = await fetch('https://codeload.github.com/namnq/workout-free-videos/tar.gz/' + revision)
      if (!response.ok) throw new Error('Exercise videos download failed: ' + response.status)
      files = await new Bun.Archive(await response.arrayBuffer()).files()
    }
    const clip = files.get('workout-free-videos-' + revision + '/media/video/' + video + '.mp4')
    if (!clip || await digest(clip) !== sha256) throw new Error('Invalid exercise video: ' + video)
    await Bun.write(target, clip)
  }
}

async function digest(file: Blob) {
  return createHash('sha256').update(await file.bytes()).digest('hex')
}
