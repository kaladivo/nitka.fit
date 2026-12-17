self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName)
    .then(cache => cache.addAll(urls.map(url => new Request(url, { cache: 'reload' })))))
})

self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('nitka-') && name !== cacheName) await caches.delete(name)
    }
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  const page = url.pathname === '/' || url.pathname === '/connect'
  const path = request.mode === 'navigate' && page ? '/index.html' : url.pathname
  if (urls.includes(path)) {
    event.respondWith(caches.open(cacheName).then(async cache => await cache.match(path) || fetch(request)))
  }
})
