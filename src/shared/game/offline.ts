/**
 * Offline play and the app icon.
 *
 * The service worker itself (server/public/sw.js) has to be served from the game's own
 * origin, so it only exists where the game is deployed (the LUTANGAI server, or any
 * static host with sw.js copied next to index.html). Here the page looks for it, and
 * once it is running hands it every file this visit has loaded, so Solo, Practice,
 * Endless and the tutorial keep working with no connection.
 */

export type OfflineState = 'unsupported' | 'unavailable' | 'installing' | 'ready'

let state: OfflineState = 'unavailable'
const listeners = new Set<(s: OfflineState) => void>()

function setState(s: OfflineState) {
  state = s
  listeners.forEach((l) => l(s))
}

export function offlineState() {
  return state
}

export function onOfflineChange(l: (s: OfflineState) => void) {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

let started = false

/** Registers the service worker where one is deployed. Safe to call more than once. */
export function registerOffline() {
  if (started || typeof window === 'undefined') return
  started = true
  if (!('serviceWorker' in navigator) || !window.isSecureContext) {
    setState('unsupported')
    return
  }
  const url = new URL('sw.js', location.href)
  // only register a worker that is really there: preview hosts have none
  fetch(url, { method: 'GET', cache: 'no-store' })
    .then((res) => {
      const type = res.headers.get('content-type') ?? ''
      if (!res.ok || !/javascript/.test(type)) throw new Error('no sw')
      return navigator.serviceWorker.register(url, { scope: './' })
    })
    .then(async (reg) => {
      setState('installing')
      await navigator.serviceWorker.ready
      const files = loadedFiles()
      ;(reg.active ?? navigator.serviceWorker.controller)?.postMessage({ type: 'cache', files })
      setState('ready')
    })
    .catch(() => setState('unavailable'))
}

/** Every same-origin script, style, image and font this visit has loaded, plus the page. */
function loadedFiles(): string[] {
  const out = new Set<string>([location.href.split('#')[0]])
  for (const e of performance.getEntriesByType('resource') as PerformanceResourceTiming[]) {
    try {
      const u = new URL(e.name)
      if (u.origin === location.origin || /fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) out.add(u.href)
    } catch {}
  }
  return [...out]
}

// ---------- the app icon ----------------------------------------------------------------

/**
 * The LUTANGAI mark (the runner between two gravity arrows, as in the menu logo) on
 * charcoal, with the gold speed line. Drawn from vectors, so every size is sharp.
 */
export function iconSvg(maskable = false): string {
  // maskable icons keep the mark inside the centre 80% safe zone
  const s = maskable ? 0.62 : 0.78
  const o = (48 - 48 * s) / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
<rect width="48" height="48" fill="#11151B"/>
<g transform="translate(${o} ${o - 1.5}) scale(${s})">
<path d="M8 18 A18 18 0 0 1 38 12" fill="none" stroke="#FFC928" stroke-width="4" stroke-linecap="square"/>
<path d="M34 6 L42 12 L33 16 Z" fill="#FFC928"/>
<path d="M40 30 A18 18 0 0 1 10 36" fill="none" stroke="#FFFFFF" stroke-width="4" stroke-linecap="square"/>
<path d="M14 42 L6 36 L15 32 Z" fill="#FFFFFF"/>
<g fill="#FFFFFF" stroke="#11151B" stroke-width="1.2"><rect x="21" y="13" width="7" height="7"/>
<path d="M20 21 h8 l2 7 h-3 l-1 -3 l-2 4 l3 6 h-3 l-3 -5 l-3 5 h-3 l4 -8 z"/></g>
</g>
<g transform="translate(0 ${maskable ? 37 : 41}) skewX(-30)"><rect x="${maskable ? 17 : 13}" width="${maskable ? 14 : 20}" height="2" fill="#FFC928"/><rect x="${maskable ? 33 : 35}" width="3" height="2" fill="#FFC928" opacity=".6"/></g>
</svg>`
}

/** The icon as a PNG data URL, rasterised in the browser. */
export function iconPng(size: number, maskable = false): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas')
      c.width = size
      c.height = size
      const g = c.getContext('2d')
      if (!g) return reject(new Error('no canvas'))
      g.drawImage(img, 0, 0, size, size)
      resolve(c.toDataURL('image/png'))
    }
    img.onerror = reject
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(iconSvg(maskable))
  })
}
