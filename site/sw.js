self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)))
})

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith('nitka-viewer-') && key !== CACHE).map(key => caches.delete(key))
  )).then(() => self.clients.claim()))
})

self.addEventListener('fetch', event => {
  const { pathname, origin } = new URL(event.request.url)
  if (origin !== self.location.origin || event.request.method !== 'GET') return
  const path = ASSETS.includes(pathname + '/') ? pathname + '/' : pathname
  if (ASSETS.includes(path)) {
    event.respondWith(fetch(event.request).catch(() => caches.match(path)))
  }
})
