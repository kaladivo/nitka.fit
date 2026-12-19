import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const worker = readFileSync(new URL('./worker.js', import.meta.url), 'utf8')
const origin = 'https://app.nitka.fit'
const bundle = (id: string) => '/_expo/static/js/web/index-' + id.repeat(32) + '.js'
const key = (id: string) => 'nitka-' + id.repeat(16)

function browser() {
  const storage = new Map<string, Map<string, Response>>()
  const caches = {
    keys: () => [...storage.keys()],
    delete: (name: string) => storage.delete(name),
    match: async (path: string, { cacheName }: { cacheName: string }) => storage.get(cacheName)?.get(path)?.clone(),
    open(name: string) {
      const entries = storage.get(name) ?? new Map<string, Response>()
      storage.set(name, entries)
      return {
        match: (path: string) => entries.get(path)?.clone(),
        delete: (path: string) => entries.delete(path),
        put: (path: string, value: Response) => entries.set(path, value),
      }
    },
  }
  function install(id: string) {
    const cacheName = key(id)
    const cache = caches.open(cacheName)
    const urls = ['/index.html', '/sync/index.js', '/nitka-plugin.zip', '/tracker.js']
    for (const path of urls) cache.put(path, new Response(id))
    const events = new Map<string, (event: object) => void>()
    const self = {
      addEventListener: events.set.bind(events),
      clients: { claim() {} },
      location: { origin },
    }
    runInNewContext(worker, { self, cacheName, caches, urls, Response, URL, fetch: () => new Response('network') })
    return {
      cache,
      activate: () => new Promise<void>(waitUntil => events.get('activate')!({ waitUntil })),
      async read(path: string, method = 'GET', mode = 'navigate') {
        let response: Promise<Response> | undefined
        events.get('fetch')!({
          request: { url: new URL(path, origin).href, mode, method },
          respondWith(value: Promise<Response>) { response = value },
        })
        return (await response)?.text()
      },
    }
  }
  return { install, caches }
}

test('a tab opening across activation can still fetch the script named by its old HTML', async () => {
  const { install, caches } = browser()
  const first = install('a')
  expect(await first.read('/')).toBe('a')
  first.cache.put('/obsolete.js', new Response('obsolete'))
  const next = install('b')
  await next.activate()
  expect(await next.read(bundle('a'))).toBe('b')
  expect(await next.read('/tracker.js')).toBe('b')
  expect(await next.read(bundle('b'))).toBe('b')
  expect(await next.read('/')).toBe('b')
  expect(await next.read('/connect')).toBe('b')
  expect(await next.read('/sync/index.js')).toBe('b')
  expect(await next.read('/nitka-plugin.zip')).toBe('b')
  expect(await next.read('/obsolete.js')).toBeUndefined()
  expect(await next.read('/share.png')).toBeUndefined()
  expect(await next.read(bundle('a'), 'POST')).toBeUndefined()
  expect(await next.read('https://other.example' + bundle('a'))).toBeUndefined()
  expect(caches.keys()).toEqual([key('b')])
})

test('the entry follows the active cache and ignores staging builds', async () => {
  const { install, caches } = browser()
  caches.open('unrelated')
  const active = install('a')
  await active.activate()
  const next = install('b')
  expect(await active.read('/tracker.js')).toBe('a')
  await next.activate()
  expect(await next.read('/tracker.js')).toBe('b')
  expect(caches.keys()).toEqual(['unrelated', key('b')])
})

test('approval and profile deletion load fresh code even with an older offline tracker controlling the tab', async () => {
  const worker = browser().install('a')
  expect(await worker.read('/delete-profile')).toBeUndefined()
  expect(await worker.read('/approve')).toBeUndefined()
  expect(await worker.read('/approve.js', 'GET', 'no-cors')).toBeUndefined()
  expect(await worker.read('/sync/approve.js', 'GET', 'cors')).toBeUndefined()
  expect(await worker.read('/tracker.js', 'GET', 'no-cors')).toBe('a')
})
