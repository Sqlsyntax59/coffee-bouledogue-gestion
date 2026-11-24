// v2: only static assets are cached. Authenticated pages (/supplier, /retailer)
// and RSC payloads must never be stored, otherwise they stay readable offline
// after logout on a shared device.
const CACHE_NAME = 'bouledogue-v2'

const STATIC_PATHS = ['/manifest.json', '/favicon.png', '/apple-touch-icon.png', '/icon-192.png', '/icon-512.png', '/boule.png']

function isStatic(url) {
  return url.pathname.startsWith('/_next/static/') || STATIC_PATHS.includes(url.pathname)
}

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((names) =>
      Promise.all(names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n)))
    )
  )
  self.clients.claim()
})

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return
  const url = new URL(e.request.url)
  if (url.origin !== self.location.origin || !isStatic(url)) return
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) {
          const clone = res.clone()
          caches.open(CACHE_NAME).then((cache) => cache.put(e.request, clone))
        }
        return res
      })
      .catch(() => caches.match(e.request))
  )
})
