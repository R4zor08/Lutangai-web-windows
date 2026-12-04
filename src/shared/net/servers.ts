import { useSyncExternalStore } from 'react'

/**
 * Where the room finds its signalling server, WebSocket relay, and ICE relays.
 *
 * - `signal` is the host's IP address on the shared Wi-Fi/hotspot (e.g.
 *   `192.168.43.1:9000` for an Android hotspot, `192.168.1.20:9000` for Wi-Fi).
 *   LAN rooms always run over the `/ws` WebSocket room relay to that IP, with
 *   zero internet needed; they never fall back to the public broker.
 * - With no `signal` set, Internet rooms use PeerJS's public broker.
 * - Ephemeral TURN credentials are minted on-demand from `iceEndpoint` (`/api/ice`);
 *   permanent TURN secrets are never bundled or injected into client code.
 */
export type NetServers = {
  /** e.g. "192.168.1.20:9000" or "lutangai.example.com". Empty for the public broker. */
  signal: string
  /** path the PeerServer listens on */
  path: string
  /** path the /ws LAN room relay listens on */
  wsPath: string
  /** endpoint that mints short-lived TURN credentials (e.g. /api/ice) */
  iceEndpoint: string
  /** use https/wss to reach the server */
  secure: boolean
  /** STUN urls, one per line in the form */
  stun: string[]
  /** Optional local-only manual TURN relays entered in Server Settings (never persisted from server HTML) */
  turn: { urls: string; username: string; credential: string }[]
}

export const DEFAULT_SERVERS: NetServers = {
  signal: '',
  path: '/peerjs',
  wsPath: '/ws',
  iceEndpoint: '/api/ice',
  secure: false,
  stun: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:global.stun.twilio.com:3478'],
  turn: [],
}

/** Default port the LUTANGAI server listens on (`npm run server`). */
export const DEFAULT_LAN_PORT = 9000

/** True for an address that only exists on a local Wi-Fi / hotspot network. */
export function isPrivateIp(host: string): boolean {
  const h = String(host ?? '').trim().toLowerCase().replace(/^\[|\]$/g, '')
  if (!h) return false
  if (h === 'localhost' || h === '::1' || h.endsWith('.local')) return true
  if (h.startsWith('fe80:') || h.startsWith('169.254.')) return true
  if (h.startsWith('127.')) return true
  if (h.startsWith('10.')) return true
  if (h.startsWith('192.168.')) return true
  const m = h.match(/^172\.(\d+)\./)
  if (m) {
    const second = Number(m[1])
    return second >= 16 && second <= 31
  }
  return false
}

/** Host part of a `host[:port]` server address (handles `[ipv6]:port`). */
export function signalHost(signal: string): string {
  const clean = String(signal ?? '').trim().replace(/^(wss?|https?):\/\//, '').replace(/\/+$/, '')
  const m = clean.match(/^(\[[^\]]+\]|[^:]+)/)
  return m ? m[1] : clean
}

/** True when the address has an explicit port. */
export function signalHasPort(signal: string): boolean {
  const clean = String(signal ?? '').trim().replace(/^(wss?|https?):\/\//, '').replace(/\/+$/, '')
  return /^(\[[^\]]+\]:\d+|[^:]+:\d+)$/.test(clean)
}

/**
 * Appends the default LUTANGAI port to a bare Wi-Fi/hotspot IP so players can
 * type just `192.168.43.1` instead of `192.168.43.1:9000`.
 */
export function withLanPort(signal: string): string {
  const clean = String(signal ?? '').trim().replace(/^(wss?|https?):\/\//, '').replace(/\/+$/, '')
  if (!clean) return ''
  if (signalHasPort(clean)) return clean
  return isPrivateIp(signalHost(clean)) ? `${clean}:${DEFAULT_LAN_PORT}` : clean
}

/**
 * The server address to use for LAN rooms, best effort:
 * the address injected by the LUTANGAI server that served this page, or the
 * page's own host when it was opened through a private Wi-Fi/hotspot IP on
 * the LUTANGAI port. Empty when the player must type the host IP.
 */
export function detectLanServerAddress(): string {
  const injected = injectedServerConfig()
  if (injected?.signal) return withLanPort(String(injected.signal))
  if (typeof location === 'undefined' || !location.host) return ''
  const hostname = location.hostname ?? ''
  if (!isPrivateIp(hostname)) return ''
  const port = location.port ?? ''
  if (port && port !== String(DEFAULT_LAN_PORT)) return ''
  return withLanPort(location.host)
}

const KEY = 'lutangai.servers.v1'
const listeners = new Set<() => void>()
let current: NetServers = load()

function injectedServerConfig(): Partial<NetServers> | undefined {
  if (typeof window === 'undefined') return undefined
  return (window as Window & { LUTANGAI_SERVER?: Partial<NetServers> }).LUTANGAI_SERVER
}

function load(): NetServers {
  const fromPage = injectedServerConfig()
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null
    const saved = raw ? (JSON.parse(raw) as Partial<NetServers>) : {}
    const merged = { ...DEFAULT_SERVERS, ...saved }
    // a server address you saved yourself wins; otherwise the server that sent the page
    if (!merged.signal && fromPage?.signal) {
      return sanitize({
        ...merged,
        signal: fromPage.signal,
        path: fromPage.path ?? merged.path,
        wsPath: fromPage.wsPath ?? merged.wsPath,
        iceEndpoint: fromPage.iceEndpoint ?? merged.iceEndpoint,
        secure: fromPage.secure ?? merged.secure,
        stun: fromPage.stun ?? merged.stun,
      })
    }
    // opened straight from the host's Wi-Fi/hotspot IP (e.g. http://192.168.43.1:9000)
    if (!merged.signal) {
      const detected = detectLanServerAddress()
      if (detected) return sanitize({ ...merged, signal: detected })
    }
    return sanitize(merged)
  } catch {
    return sanitize({ ...DEFAULT_SERVERS, ...(fromPage ?? {}), turn: [] })
  }
}

function normalizePath(raw: unknown, fallback: string): string {
  const cleaned = '/' + String(raw ?? fallback).trim().replace(/^\/+/, '').replace(/\/+$/, '')
  return cleaned === '/' ? fallback : cleaned
}

export function sanitize(s: Partial<NetServers>): NetServers {
  const signal = withLanPort(String(s.signal ?? ''))
  const iceRaw = String(s.iceEndpoint ?? '/api/ice').trim()
  const iceEndpoint = /^https?:\/\//.test(iceRaw) ? iceRaw : iceRaw ? normalizePath(iceRaw, '/api/ice') : ''
  return {
    signal,
    path: normalizePath(s.path, '/peerjs'),
    wsPath: normalizePath(s.wsPath, '/ws'),
    iceEndpoint,
    secure: !!s.secure,
    stun: (s.stun ?? []).map((u) => String(u).trim()).filter((u) => /^stuns?:/.test(u)),
    turn: (s.turn ?? [])
      .filter((t) => t && /^turns?:/.test(String(t.urls).trim()))
      .map((t) => ({ urls: String(t.urls).trim(), username: String(t.username ?? ''), credential: String(t.credential ?? '') })),
  }
}

export function getServers(): NetServers {
  return current
}

export function saveServers(next: Partial<NetServers>) {
  current = sanitize({ ...current, ...next })
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {}
  listeners.forEach((l) => l())
}

export function resetServers() {
  saveServers(DEFAULT_SERVERS)
}

export function useServers(): NetServers {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => current,
    () => current,
  )
}

export function serverHttpBase(s: NetServers = current): string | null {
  const signal = withLanPort(s.signal)
  if (!signal) return null
  return `${s.secure ? 'https' : 'http'}://${signal}`
}

export function serverWsUrl(s: NetServers = current): string | null {
  const signal = withLanPort(s.signal)
  if (!signal) return null
  return `${s.secure ? 'wss' : 'ws'}://${signal}${s.wsPath}`
}

export type ServerHealth = {
  ok: boolean
  wsPath?: string
  peerjsPath?: string
  peers?: number
  wsClients?: number
  rooms?: number
  iceAvailable?: boolean
  lanAddresses?: { name: string; address: string; isPrivate: boolean }[]
  error?: string
}

/** Checks reachability and diagnostics on the configured LUTANGAI server. */
export async function checkServerHealth(s: NetServers = current): Promise<ServerHealth> {
  const base = serverHttpBase(s)
  if (!base) return { ok: false, error: 'No server address entered.' }
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 4000) : null
  try {
    const res = await fetch(`${base}/health`, { cache: 'no-store', signal: ctrl?.signal })
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` }
    const data = (await res.json()) as Partial<ServerHealth>
    if (!data?.ok) return { ok: false, error: 'Unexpected health response.' }
    return { ok: true, ...data }
  } catch (err) {
    const msg = err instanceof Error && err.name === 'AbortError' ? 'Timed out (4s)' : 'Server unreachable'
    return { ok: false, error: msg }
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/**
 * Resolves ICE servers for WebRTC PeerJS connections.
 * LAN mode returns [] so media/data never leaves the local subnet;
 * Internet mode fetches ephemeral TURN credentials from `iceEndpoint` when available.
 */
export async function fetchIceServers(network: 'internet' | 'lan', s: NetServers = current): Promise<RTCIceServer[]> {
  if (network === 'lan') return []
  const localIce: RTCIceServer[] = [
    ...s.stun.map((urls) => ({ urls })),
    ...s.turn.map((t) => ({ urls: t.urls, username: t.username, credential: t.credential })),
  ]
  const injected = injectedServerConfig()
  const base = serverHttpBase(s)
  const endpoint = s.iceEndpoint
  const url = !endpoint
    ? null
    : /^https?:\/\//.test(endpoint)
      ? endpoint
      : base
        ? `${base}${endpoint}`
        : injected?.iceEndpoint
          ? endpoint
          : null

  if (!url) return localIce

  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 2500) : null
  try {
    const res = await fetch(url, { cache: 'no-store', signal: ctrl?.signal })
    if (!res.ok) return localIce
    const data = (await res.json()) as { iceServers?: RTCIceServer[] }
    if (!Array.isArray(data?.iceServers) || data.iceServers.length === 0) return localIce
    return [...data.iceServers, ...localIce]
  } catch {
    return localIce
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/** The PeerJS options for a room on `network`, from the saved servers (and optional resolved ICE list). */
export function peerOptions(network: 'internet' | 'lan', s: NetServers = current, resolvedIce?: RTCIceServer[]) {
  const iceServers: RTCIceServer[] =
    resolvedIce ??
    (network === 'lan'
      ? // local addresses only: the race forms on the shared network or not at all
        []
      : [...s.stun.map((urls) => ({ urls })), ...s.turn.map((t) => ({ urls: t.urls, username: t.username, credential: t.credential }))])
  const base = { debug: 0 as const, config: { iceServers } }
  if (!s.signal) return base
  const [host, port] = splitHost(withLanPort(s.signal))
  return { ...base, host, port: port ?? (s.secure ? 443 : 80), path: s.path, secure: s.secure }
}

function splitHost(v: string): [string, number | undefined] {
  const m = v.match(/^(\[[^\]]+\]|[^:]+)(?::(\d+))?$/)
  if (!m) return [v, undefined]
  return [m[1], m[2] ? Number(m[2]) : undefined]
}

/** A link that opens the game straight into joining this room. */
export function inviteLink(code: string, network: 'internet' | 'lan'): string {
  if (typeof location === 'undefined') return code
  // LAN invites must carry the host's Wi-Fi/hotspot IP, not `localhost`:
  // guests on other devices cannot reach this device through its own loopback.
  const lanSignal = network === 'lan' ? withLanPort(current.signal) : ''
  const url = lanSignal
    ? new URL(`${current.secure ? 'https' : 'http'}://${lanSignal}${location.pathname}`)
    : new URL(location.href)
  url.searchParams.set('room', code)
  if (network === 'lan') url.searchParams.set('net', 'lan')
  else url.searchParams.delete('net')
  return url.toString()
}

/** A room code and network from the page address, when someone opened an invite link. */
export function invitedTo(): { code: string; network: 'internet' | 'lan' } | null {
  if (typeof location === 'undefined') return null
  try {
    const p = new URL(location.href).searchParams
    const code = (p.get('room') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5)
    if (code.length !== 5) return null
    return { code, network: p.get('net') === 'lan' ? 'lan' : 'internet' }
  } catch {
    return null
  }
}
