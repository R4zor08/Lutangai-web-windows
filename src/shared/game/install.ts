/**
 * Installing LUTANGAI to the home screen, so phones run it fullscreen and sideways
 * without browser bars. Android/Chrome hands us a prompt to show; iOS Safari has no
 * prompt, so the menu explains the Share-sheet step instead.
 */

import { iconPng, iconSvg } from './offline'

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

let deferred: InstallEvent | null = null
const listeners = new Set<() => void>()

if (typeof window !== 'undefined') {
  addManifest()
  // the browser fires this early, often before the menu mounts, so keep it here
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e as InstallEvent
    listeners.forEach((l) => l())
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    listeners.forEach((l) => l())
  })
}

/** How this device can install the game, or null when it cannot or already has. */
export function installKind(): 'prompt' | 'ios' | null {
  if (typeof window === 'undefined') return null
  if (isStandalone()) return null
  if (!window.matchMedia?.('(pointer: coarse)').matches) return null
  if (deferred) return 'prompt'
  const ua = navigator.userAgent
  const ios = /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1)
  // only Safari can add to the home screen on iOS
  if (ios && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua)) return 'ios'
  return null
}

/** Shows the browser's own install prompt; true when the player accepted. */
export async function promptInstall() {
  if (!deferred) return false
  const e = deferred
  deferred = null
  await e.prompt()
  const { outcome } = await e.userChoice
  listeners.forEach((l) => l())
  return outcome === 'accepted'
}

export function onInstallChange(l: () => void) {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export function isStandalone() {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.matchMedia?.('(display-mode: fullscreen)').matches && !document.fullscreenElement) ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

/**
 * A complete web app manifest with the LUTANGAI icons, so the browser knows the game
 * can be installed, fullscreen and landscape. A deployed copy can ship its own
 * manifest.webmanifest (server/public), which this leaves alone.
 */
function addManifest() {
  if (document.querySelector('link[rel="manifest"]')) return
  const link = document.createElement('link')
  link.rel = 'manifest'
  document.head.appendChild(link)
  const scope = new URL('./', location.href).href
  const base = {
    id: 'lutangai',
    name: 'LUTANGAI — Flip. Run. Survive. Win.',
    short_name: 'LUTANGAI',
    description: 'A gravity-switching arcade racer for up to eight runners, solo or on the same Wi-Fi.',
    start_url: scope,
    scope,
    display: 'fullscreen',
    display_override: ['fullscreen', 'standalone'],
    orientation: 'landscape',
    background_color: '#11151B',
    theme_color: '#11151B',
    categories: ['games'],
  }
  const write = (icons: { src: string; sizes: string; type: string; purpose?: string }[]) => {
    link.href = 'data:application/manifest+json,' + encodeURIComponent(JSON.stringify({ ...base, icons }))
  }
  const svg = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(iconSvg())
  write([{ src: svg, sizes: 'any', type: 'image/svg+xml' }])
  // PNGs for installers that want them, rasterised from the same mark
  Promise.all([iconPng(192), iconPng(512), iconPng(512, true), iconPng(180)])
    .then(([i192, i512, mask, apple]) => {
      write([
        { src: i192, sizes: '192x192', type: 'image/png' },
        { src: i512, sizes: '512x512', type: 'image/png' },
        { src: mask, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        { src: svg, sizes: 'any', type: 'image/svg+xml' },
      ])
      if (!document.querySelector('link[rel="apple-touch-icon"]')) {
        const a = document.createElement('link')
        a.rel = 'apple-touch-icon'
        a.href = apple
        document.head.appendChild(a)
      }
    })
    .catch(() => {})
  for (const [name, content] of [
    ['apple-mobile-web-app-capable', 'yes'],
    ['mobile-web-app-capable', 'yes'],
    ['apple-mobile-web-app-status-bar-style', 'black-translucent'],
    ['apple-mobile-web-app-title', 'LUTANGAI'],
    ['theme-color', '#11151B'],
  ]) {
    if (document.querySelector(`meta[name="${name}"]`)) continue
    const m = document.createElement('meta')
    m.name = name
    m.content = content
    document.head.appendChild(m)
  }
}
