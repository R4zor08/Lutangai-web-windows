/**
 * LUTANGAI offline service worker.
 *
 * Caches the app shell and every asset URL reported by the page via
 * `{ type: 'cache', files }` so Solo, Practice, Endless and Tutorial play offline.
 * Signalling (/peerjs) and health checks (/health) always bypass the cache.
 */

const CACHE_NAME = 'lutangai-offline-v1'

function isBypassPath(pathname) {
  return (
    pathname === '/peerjs' ||
    pathname.startsWith('/peerjs/') ||
    pathname === '/ws' ||
    pathname.startsWith('/ws/') ||
    pathname.startsWith('/api/') ||
    pathname === '/health' ||
    pathname.endsWith('/sw.js')
  )
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(['./', './manifest.webmanifest', './icon.svg', './icon-192.png']).catch(() => {}))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('lutangai-') && k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('message', (event) => {
  const data = event.data
  if (!data || data.type !== 'cache' || !Array.isArray(data.files)) return
  event.waitUntil(cacheLoadedFiles(data.files))
})

async function cacheLoadedFiles(files) {
  const cache = await caches.open(CACHE_NAME)
  await Promise.allSettled(
    files.map(async (raw) => {
      if (typeof raw !== 'string') return
      let url
      try {
        url = new URL(raw, self.location.href)
      } catch {
        return
      }
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return
      if (isBypassPath(url.pathname)) return
      if (await cache.match(url.href)) return
      try {
        const res = await fetch(url.href)
        if (res.ok || res.type === 'opaque') {
          await cache.put(url.href, res.clone())
        }
      } catch {
        // Retry no-cors for cross-origin stylesheet/font resources if needed
        if (url.origin !== self.location.origin) {
          const res = await fetch(url.href, { mode: 'no-cors' })
          if (res.type === 'opaque') await cache.put(url.href, res)
        }
      }
    }),
  )
}

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return

  let url
  try {
    url = new URL(req.url)
  } catch {
    return
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return
  if (isBypassPath(url.pathname)) return

  // Navigations: network-first so fresh builds & injected server config win, falling back offline
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone()
            caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {})
          }
          return res
        })
        .catch(async () => (await caches.match(req)) || (await caches.match('./')) || Response.error()),
    )
    return
  }

  // Same-origin assets & fonts: cache-first, populating cache on miss
  const isLocal = url.origin === self.location.origin
  const isFonts = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)
  if (!isLocal && !isFonts) return

  event.respondWith(
    caches.match(req).then(async (cached) => {
      if (cached) return cached
      const res = await fetch(req)
      if (res.ok || res.type === 'opaque') {
        const copy = res.clone()
        caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {})
      }
      return res
    }),
  )
})
