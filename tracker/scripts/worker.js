self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName)
    .then(cache => cache.addAll(urls.map(url => new Request(url, { cache: 'reload' })))))
})

self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') event.waitUntil(self.skipWaiting())
})

const previous = '/.nitka-previous'

async function activate() {
  const older = (await caches.keys()).filter(name => /^nitka-[a-f0-9]{16}$/.test(name) && name !== cacheName)
  let active
  for (const name of older) {
    const cache = await caches.open(name)
    // Only an activated build has this marker. A newer install may never have served a page.
    if (await cache.match(previous)) {
      active = name
      await cache.delete(previous)
      break
    }
    if (!active && await cache.match('/index.html')) active = name
  }
  const current = await caches.open(cacheName)
  await current.put(previous, new Response(active || ''))
  for (const name of older) {
    if (name !== active) await caches.delete(name)
  }
  await self.clients.claim()
}

self.addEventListener('activate', event => event.waitUntil(activate()))

async function previousScript(path, request) {
  const marker = await caches.match(previous, { cacheName })
  const name = await marker?.text()
  return (name && await caches.match(path, { cacheName: name })) || fetch(request)
}

self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  const page = url.pathname === '/' || url.pathname === '/connect'
  const path = request.mode === 'navigate' && page ? '/index.html' : url.pathname
  if (urls.includes(path)) {
    event.respondWith(caches.match(path, { cacheName }).then(response => response || fetch(request)))
  } else if (/^\/_expo\/static\/js\/web\/[\w.-]+-[a-f0-9]{32}\.js$/.test(path)) {
    // Another tab may already have the previous HTML but still need its bundle.
    event.respondWith(previousScript(path, request))
  }
})
