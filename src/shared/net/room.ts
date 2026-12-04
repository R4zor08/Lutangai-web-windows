import { useSyncExternalStore } from 'react'

import { DT } from '../game/constants'
import { AI_NAMES, CHARACTERS } from '../game/data'
import type { NetState, SkillKind } from '../game/race'
import { newMatchSeed } from '../game/rng'

import {
  cleanChar,
  cleanName,
  clockOffset,
  GO_AFTER,
  INPUT_STRIKE_LIMIT,
  InputGuard,
  LINEUP_TIME,
  parseMsg,
  PROTOCOL_VERSION,
  qualityForPing,
  raceRules,
  Referee,
  STRIKE_LIMIT,
  type ConnectionQuality,
  type InputAction,
  type Member,
  type Msg,
  type RaceStart,
  type RoomSettings,
  type SnapshotMsg,
} from './protocol'
import { fetchIceServers, getServers, peerOptions, serverWsUrl } from './servers'
import { PeerTransport, WsRelayTransport, type RoomTransport, type TransportKind } from './transport'

export type { ConnectionQuality, Member, RaceStart, RoomSettings } from './protocol'

/**
 * Online rooms across dual transports:
 * - WebSocket room relay (`/ws`) when connected to a LUTANGAI server in LAN mode
 *   (reliable offline Wi-Fi/hotspot play with zero internet or ICE requirements).
 * - PeerJS/WebRTC DataChannels for Internet P2P (with STUN + ephemeral TURN via `/api/ice`)
 *   and PeerJS-only fallback.
 *
 * All v3 matches use input-based host-authoritative simulation: guests send compact
 * `InputMsg` actions, the host validates via `InputGuard` and runs the authoritative
 * physics/bots, and broadcasts `SnapshotMsg` updates back to all guests.
 */

export const MAX_RUNNERS = 8

export type RoomStatus = 'idle' | 'connecting' | 'lobby' | 'error'
export type Network = 'internet' | 'lan'

export type RoomSnapshot = {
  status: RoomStatus
  network: Network
  transport: TransportKind | null
  isHost: boolean
  code: string
  selfId: string
  members: Member[]
  settings: RoomSettings
  error: string | null
  closedReason: string | null
  race: RaceStart | null
  racing: boolean
  rematch: string[]
  away: string[]
  reconnecting: boolean
  ping: number | null
  quality: ConnectionQuality | null
  rejected: number
}

export const DEFAULT_SETTINGS: RoomSettings = {
  mode: 'solo',
  mapId: 'the-crossing',
  length: 'standard',
  bots: 0,
  difficulty: 'normal',
  track: 'normal',
  skills: true,
  style: 'arcade',
}

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const ID_PREFIX: Record<Network, string> = { internet: 'lutangai-v1-', lan: 'lutangai-lan-v1-' }
const START_LEAD_MS = 1500
const GRACE_MS = 20000
const RETRIES = 5

let snap: RoomSnapshot = {
  status: 'idle',
  network: 'internet',
  transport: null,
  isHost: false,
  code: '',
  selfId: '',
  members: [],
  settings: DEFAULT_SETTINGS,
  error: null,
  closedReason: null,
  race: null,
  racing: false,
  rematch: [],
  away: [],
  reconnecting: false,
  ping: null,
  quality: null,
  rejected: 0,
}

const listeners = new Set<() => void>()
let transport: RoomTransport | null = null
let transportFactoryOverride: ((network: Network) => RoomTransport | Promise<RoomTransport>) | null = null
let sessionGen = 0
let timeout: ReturnType<typeof setTimeout> | null = null
let hostOpen = false

/** Queued authoritative snapshots (guest) and validated guest inputs (host) */
let incomingSnapshots: { msg: SnapshotMsg; at: number }[] = []
let incomingInputs: { id: string; seq: number; tick: number; action: InputAction; emote?: number }[] = []
const departed = new Set<string>()
let hostTickRef = 0

/* host: member <-> transport connection mapping */
const guestConn = new Map<string, string>() // memberId -> connId
const alias = new Map<string, string>() // connId -> memberId
const tokens = new Map<string, string>() // rejoinToken -> memberId
const grace = new Map<string, ReturnType<typeof setTimeout>>()
const inputGuard = new InputGuard()
const referee = new Referee(raceRules(DEFAULT_SETTINGS))

/* legacy remote state maps (kept for compatibility if needed) */
const remote = new Map<string, { s: NetState; at: number }>()
let knocks: { target: string; by: string; skill: SkillKind }[] = []

/* guest reconnect state */
let token = ''
let profile = { name: '', charId: '' }
let retryTimer: ReturnType<typeof setTimeout> | null = null

/* clock sync */
let offset = 0
let pings: { t0: number; host: number; t1: number }[] = []
let pingBurstTimer: ReturnType<typeof setInterval> | null = null
let pingSlowTimer: ReturnType<typeof setInterval> | null = null

function set(patch: Partial<RoomSnapshot>) {
  snap = { ...snap, ...patch }
  listeners.forEach((l) => l())
}

export function useRoom(): RoomSnapshot {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => snap,
    () => snap,
  )
}

export function getRoom(): RoomSnapshot {
  return snap
}

/** Shared clock in host-clock milliseconds. */
export function netNow(): number {
  return Date.now() + offset
}

/** Optional test hook to inject deterministic mock transports in automated tests. */
export function setTransportFactory(fn: ((network: Network) => RoomTransport | Promise<RoomTransport>) | null) {
  transportFactoryOverride = fn
}

async function buildTransport(network: Network): Promise<RoomTransport> {
  if (transportFactoryOverride) return await transportFactoryOverride(network)
  const s = getServers()
  if (network === 'lan') {
    // LAN always talks to the host's Wi-Fi/hotspot IP address over the /ws
    // relay. There is no internet fallback: the public broker cannot see
    // devices on an offline hotspot, so fail fast with the fix instead.
    const wsUrl = serverWsUrl(s)
    if (!wsUrl) {
      throw new Error(
        'LAN needs the host IP address. Put every device on the same Wi-Fi or hotspot, run the server on the host, and enter its IP (e.g. 192.168.43.1:9000) under Servers.',
      )
    }
    return new WsRelayTransport(wsUrl)
  }
  const ice = await fetchIceServers(network, s)
  return new PeerTransport(ID_PREFIX[network], peerOptions(network, s, ice))
}

function makeCode() {
  let c = ''
  const buf = new Uint32Array(5)
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(buf)
  else for (let i = 0; i < 5; i++) buf[i] = Math.floor(Math.random() * 1e9)
  for (let i = 0; i < 5; i++) c += CODE_CHARS[buf[i] % CODE_CHARS.length]
  return c
}

export function normalizeCode(raw: string) {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 5)
}

function clearTimers() {
  if (timeout) clearTimeout(timeout)
  timeout = null
  if (retryTimer) clearTimeout(retryTimer)
  retryTimer = null
  if (pingBurstTimer) clearInterval(pingBurstTimer)
  pingBurstTimer = null
  if (pingSlowTimer) clearInterval(pingSlowTimer)
  pingSlowTimer = null
}

function fail(message: string, hostClosed = false) {
  teardown()
  set({
    status: 'error',
    error: message,
    closedReason: hostClosed ? message : null,
    members: [],
    race: null,
    racing: false,
    transport: null,
  })
}

function teardown(delayDestroy = false) {
  sessionGen++
  clearTimers()
  const old = transport
  transport = null
  if (old) {
    if (delayDestroy) setTimeout(() => old.destroy(), 40)
    else old.destroy()
  }
  hostOpen = false
  incomingSnapshots = []
  incomingInputs = []
  departed.clear()
  hostTickRef = 0
  remote.clear()
  knocks = []
  guestConn.clear()
  alias.clear()
  tokens.clear()
  grace.forEach((t) => clearTimeout(t))
  grace.clear()
  inputGuard.reset()
  pings = []
  offset = 0
  if (snap.away.length || snap.reconnecting) set({ away: [], reconnecting: false })
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => {
    if (snap.isHost && snap.status === 'lobby' && transport) {
      transport.notifyHostClosed('The host closed the room.')
    }
  })
}

/* ---------------- host ---------------- */

export function createRoom(name: string, charId: string, network: Network = 'internet', attempt = 0) {
  teardown()
  const gen = sessionGen
  const code = makeCode()
  set({
    status: 'connecting',
    network,
    transport: null,
    isHost: true,
    code,
    error: null,
    closedReason: null,
    members: [],
    race: null,
    racing: false,
    settings: snap.settings,
    rejected: 0,
    ping: null,
    quality: null,
  })

  const custom = !!getServers().signal
  timeout = setTimeout(
    () =>
      fail(
        network === 'lan' && !custom
          ? 'LAN needs the host IP address. Put every device on the same Wi-Fi or hotspot and enter its IP (e.g. 192.168.43.1:9000) under Servers.'
          : custom
            ? `Could not reach the LUTANGAI server at ${getServers().signal}. Check it is running and on this network.`
            : 'Could not reach the matchmaking server. Check your connection and try again.',
      ),
    12000,
  )

  void buildTransport(network)
    .catch((err: unknown) => {
      if (gen === sessionGen) fail(err instanceof Error ? err.message : 'Could not open the room. Try again.')
      return null
    })
    .then((tr) => {
      if (!tr) return
    if (gen !== sessionGen) {
      tr.destroy()
      return
    }
    transport = tr
    set({ transport: tr.kind })

    tr.create(code, {
      onReady: ({ selfId, code: assignedCode }) => {
        if (gen !== sessionGen) return
        if (timeout) clearTimeout(timeout)
        timeout = null
        set({
          status: 'lobby',
          code: assignedCode,
          selfId,
          members: [{ id: selfId, name: cleanName(name), charId: cleanChar(charId), host: true, ready: true, ping: 0, quality: 'good' }],
        })
      },
      onPeerOpen: () => {},
      onPeerClose: (connId, transient) => {
        if (gen !== sessionGen) return
        guestGone(connId, Boolean(transient))
      },
      onData: (connId, raw) => {
        if (gen !== sessionGen) return
        const m = parseMsg(raw)
        if (m) onHostData(connId, m)
      },
      onHostClosed: () => {},
      onError: (err) => {
        if (gen !== sessionGen) return
        if (err.type === 'unavailable-id' && attempt < 3) {
          createRoom(name, charId, network, attempt + 1)
          return
        }
        if (snap.status === 'lobby' && err.type !== 'network' && err.type !== 'server-error') return
        fail(
          err.message ??
            (err.type === 'browser-incompatible'
              ? 'This browser cannot play online.'
              : 'The room could not be opened. Try again.'),
        )
      },
    })
  })
}

function hostRaceTime(): number {
  const r = snap.race
  if (!r?.startAt) return 0
  const lineup = r.humans.length + r.bots.length >= 2 ? LINEUP_TIME : 0
  return (netNow() - r.startAt) / 1000 - lineup - GO_AFTER
}

function currentHostTick(): number {
  return Math.max(hostTickRef, Math.max(0, Math.round(hostRaceTime() / DT)))
}

export function setHostTick(tick: number) {
  hostTickRef = tick
}

function onHostData(connId: string, m: Msg) {
  const from = alias.get(connId) ?? connId
  const known = guestConn.get(from) === connId

  if (m.type === 'ping') {
    transport?.sendToPeer(connId, { type: 'pong', t0: m.t0, host: Date.now() } satisfies Msg)
    if (known && typeof m.rtt === 'number') {
      const pingVal = Math.round(m.rtt)
      const q = qualityForPing(pingVal)
      const cur = snap.members.find((x) => x.id === from)
      if (cur && (cur.ping == null || Math.abs(cur.ping - pingVal) >= 8 || cur.quality !== q)) {
        set({ members: snap.members.map((x) => (x.id === from ? { ...x, ping: pingVal, quality: q } : x)) })
        if (!snap.racing) broadcastRoster()
      }
    }
    return
  }

  if (m.type === 'hello') {
    const prev = m.token ? tokens.get(m.token) : undefined
    if (prev && snap.members.some((x) => x.id === prev)) {
      const t = grace.get(prev)
      if (t) clearTimeout(t)
      grace.delete(prev)
      alias.set(connId, prev)
      const oldConn = guestConn.get(prev)
      guestConn.set(prev, connId)
      if (oldConn && oldConn !== connId) transport?.closePeer(oldConn)
      departed.delete(prev)
      set({ away: snap.away.filter((x) => x !== prev) })
      transport?.sendToPeer(connId, { type: 'welcome', id: prev, race: snap.racing ? snap.race : null } satisfies Msg)
      broadcastRoster()
      return
    }
    if (connId.startsWith('bot-')) {
      transport?.sendToPeer(connId, { type: 'full' } satisfies Msg)
      setTimeout(() => transport?.closePeer(connId), 300)
      return
    }
    if (snap.racing) {
      transport?.sendToPeer(connId, { type: 'busy' } satisfies Msg)
      setTimeout(() => transport?.closePeer(connId), 300)
      return
    }
    if (snap.members.length >= MAX_RUNNERS) {
      transport?.sendToPeer(connId, { type: 'full' } satisfies Msg)
      setTimeout(() => transport?.closePeer(connId), 300)
      return
    }
    guestConn.set(connId, connId)
    if (m.token) tokens.set(m.token, connId)
    const members = [
      ...snap.members.filter((x) => x.id !== connId),
      { id: connId, name: cleanName(m.name), charId: cleanChar(m.charId), host: false, ready: false, ping: null, quality: null },
    ]
    set({ members, settings: { ...snap.settings, bots: Math.min(snap.settings.bots, MAX_RUNNERS - members.length) } })
    transport?.sendToPeer(connId, { type: 'welcome', id: connId, race: null } satisfies Msg)
    broadcastRoster()
    return
  }

  if (!known) return

  if (m.type === 'profile') {
    set({ members: snap.members.map((x) => (x.id === from ? { ...x, name: cleanName(m.name), charId: cleanChar(m.charId) } : x)) })
    broadcastRoster()
  } else if (m.type === 'ready') {
    set({ members: snap.members.map((x) => (x.id === from ? { ...x, ready: m.ready } : x)) })
    broadcastRoster()
  } else if (m.type === 'input') {
    if (!snap.race || m.seed !== snap.race.seed) return
    if (!snap.race.humans.some((h) => h.id === from)) return
    const v = inputGuard.accept(from, m, currentHostTick(), Date.now())
    if (!v.ok) {
      rejectInput(from)
      return
    }
    incomingInputs.push({ id: from, seq: m.seq, tick: m.tick, action: m.action, emote: m.emote })
  } else if (m.type === 'state') {
    if (!snap.race || m.seed !== snap.race.seed) return
    if (m.id !== from || m.bots) {
      rejectState(from)
      return
    }
    if (!snap.race.humans.some((h) => h.id === from)) return
    const v = referee.check(from, m.s, hostRaceTime())
    if (!v.ok) {
      rejectState(from)
      return
    }
    remote.set(m.id, { s: m.s, at: performance.now() })
    for (const [id, cId] of guestConn) {
      if (id !== from) transport?.sendToPeer(cId, m)
    }
  } else if (m.type === 'left') {
    if (m.id !== from) return
    departed.add(from)
    for (const [id, cId] of guestConn) {
      if (id !== from) transport?.sendToPeer(cId, { type: 'left', id: from } satisfies Msg)
    }
  } else if (m.type === 'rematch') {
    addVote(from)
  } else if (m.type === 'knock') {
    if (!snap.race || m.seed !== snap.race.seed) return
    if (!referee.checkKnock(from, hostRaceTime(), m.skill).ok) return
    const by = snap.members.find((x) => x.id === from)?.name ?? m.by
    const k = { type: 'knock' as const, seed: m.seed, target: m.target, by, skill: m.skill }
    if (m.target === snap.selfId || m.target.startsWith('bot-')) knocks.push({ target: m.target, by, skill: m.skill })
    else {
      const cId = guestConn.get(m.target)
      if (cId) transport?.sendToPeer(cId, k satisfies Msg)
    }
  }
}

function rejectInput(id: string) {
  set({ rejected: snap.rejected + 1 })
  if (inputGuard.strikes(id) >= INPUT_STRIKE_LIMIT && !departed.has(id)) {
    departed.add(id)
    transport?.broadcast({ type: 'left', id } satisfies Msg)
  }
}

function rejectState(id: string) {
  set({ rejected: snap.rejected + 1 })
  if (referee.strikes(id) >= STRIKE_LIMIT && !departed.has(id)) {
    departed.add(id)
    transport?.broadcast({ type: 'left', id } satisfies Msg)
  }
}

function guestGone(connId: string, _transient: boolean) {
  const id = alias.get(connId) ?? connId
  alias.delete(connId)
  if (guestConn.get(id) !== connId) return
  guestConn.delete(id)
  if (snap.racing && snap.race && snap.race.humans.some((h) => h.id === id) && snap.members.some((x) => x.id === id) && !grace.has(id)) {
    set({ away: [...snap.away, id] })
    broadcastRoster()
    grace.set(
      id,
      setTimeout(() => {
        grace.delete(id)
        dropGuest(id)
      }, GRACE_MS),
    )
    return
  }
  dropGuest(id)
}

function dropGuest(id: string) {
  const cId = guestConn.get(id)
  if (!cId && !snap.members.some((x) => x.id === id)) return
  if (cId) {
    transport?.closePeer(cId)
    guestConn.delete(id)
  }
  departed.add(id)
  const t = grace.get(id)
  if (t) clearTimeout(t)
  grace.delete(id)
  set({
    members: snap.members.filter((x) => x.id !== id),
    rematch: snap.rematch.filter((x) => x !== id),
    away: snap.away.filter((x) => x !== id),
  })
  transport?.broadcast({ type: 'left', id } satisfies Msg)
  broadcastRoster()
}

function addVote(id: string) {
  if (snap.rematch.includes(id)) return
  set({ rematch: [...snap.rematch, id] })
  broadcastRoster()
  if (snap.members.every((m) => snap.rematch.includes(m.id))) {
    set({ racing: false, members: snap.members.map((m) => ({ ...m, ready: true })) })
    startRace()
  }
}

export function voteRematch() {
  if (snap.status !== 'lobby') return
  if (snap.isHost) addVote(snap.selfId)
  else if (hostOpen) {
    set({ rematch: [...snap.rematch.filter((x) => x !== snap.selfId), snap.selfId] })
    transport?.sendToHost({ type: 'rematch' } satisfies Msg)
  }
}

function broadcastRoster() {
  const m: Msg = {
    type: 'roster',
    members: snap.members,
    settings: snap.settings,
    rematch: snap.rematch,
    away: snap.away,
    racing: snap.racing,
  }
  transport?.broadcast(m)
}

export function updateSettings(patch: Partial<RoomSettings>) {
  if (!snap.isHost || snap.racing) return
  const settings = { ...snap.settings, ...patch }
  settings.bots = Math.max(0, Math.min(settings.bots, MAX_RUNNERS - snap.members.length))
  set({ settings })
  broadcastRoster()
}

export function allReady(members: Member[] = snap.members): boolean {
  return members.every((m) => m.host || m.ready)
}

export function startRace() {
  if (!snap.isHost || snap.status !== 'lobby' || snap.racing) return
  if (!allReady()) return
  const seed = newMatchSeed()
  const taken = new Set(snap.members.map((m) => m.charId))
  const free = CHARACTERS.filter((c) => !taken.has(c.id))
  const pool = free.length ? free : CHARACTERS
  const names = [...AI_NAMES].sort(() => Math.random() - 0.5)
  const race: RaceStart = {
    seed,
    settings: snap.settings,
    humans: snap.members.map(({ id, name, charId }) => ({ id, name, charId })),
    bots: Array.from({ length: Math.min(snap.settings.bots, MAX_RUNNERS - snap.members.length) }, (_, i) => ({
      id: `bot-${i}`,
      name: names[i % names.length],
      charId: pool[i % pool.length].id,
    })),
    startAt: netNow() + START_LEAD_MS,
  }
  incomingSnapshots = []
  incomingInputs = []
  remote.clear()
  departed.clear()
  hostTickRef = 0
  inputGuard.reset()
  referee.reset(raceRules(snap.settings))
  const members = snap.members.map((m) => ({ ...m, ready: m.host }))
  set({ race, rematch: [], racing: true, members, rejected: 0 })
  transport?.broadcast({ type: 'start', race } satisfies Msg)
  broadcastRoster()
}

export function markRaceOver() {
  if (!snap.isHost || !snap.racing) return
  set({ racing: false })
  broadcastRoster()
}

/* ---------------- guest ---------------- */

export function joinRoom(rawCode: string, name: string, charId: string, network: Network = 'internet') {
  teardown()
  const gen = sessionGen
  const code = normalizeCode(rawCode)
  const lan = network === 'lan'
  token = Math.random().toString(36).slice(2) + Date.now().toString(36)
  profile = { name: cleanName(name), charId: cleanChar(charId) }
  set({
    status: 'connecting',
    network,
    transport: null,
    isHost: false,
    code,
    error: null,
    closedReason: null,
    members: [],
    race: null,
    racing: false,
    ping: null,
    quality: null,
  })

  timeout = setTimeout(
    () =>
      fail(
        lan
          ? `Could not reach LAN room ${code} at ${getServers().signal || 'the host IP'}. Both devices need to be on the same Wi-Fi or hotspot, and some guest or office networks keep devices apart.`
          : `Could not reach room ${code}. Check the code and that the host is still in the lobby.`,
      ),
    15000,
  )

  connectGuest(code, network, gen, false)
}

function connectGuest(code: string, network: Network, gen: number, isRetry: boolean, attempt = 0) {
  void buildTransport(network)
    .catch((err: unknown) => {
      if (gen === sessionGen) {
        if (isRetry) reconnect(attempt + 1)
        else fail(err instanceof Error ? err.message : 'Could not connect. Try again.')
      }
      return null
    })
    .then((tr) => {
      if (!tr) return
      if (gen !== sessionGen) {
        tr.destroy()
        return
      }
    transport = tr
    set({ transport: tr.kind })

    tr.join(code, token, {
      onReady: ({ selfId, code: joinedCode }) => {
        if (gen !== sessionGen) return
        set({ selfId, code: joinedCode })
      },
      onPeerOpen: () => {
        if (gen !== sessionGen) return
        hostOpen = true
        tr.sendToHost({ type: 'hello', name: profile.name, charId: profile.charId, token, v: PROTOCOL_VERSION } satisfies Msg)
        syncClock()
      },
      onData: (_from, raw) => {
        if (gen !== sessionGen) return
        const m = parseMsg(raw)
        if (m) onGuestData(m)
      },
      onPeerClose: () => {
        if (gen !== sessionGen || snap.status === 'idle') return
        hostOpen = false
        if (snap.status === 'lobby' && snap.racing) reconnect(attempt)
        else fail('The host closed the room.', true)
      },
      onHostClosed: (reason) => {
        if (gen !== sessionGen || snap.status === 'idle') return
        hostOpen = false
        fail(reason || 'The host closed the room.', true)
      },
      onError: (err) => {
        if (gen !== sessionGen) return
        if (isRetry) {
          if (transport === tr) reconnect(attempt + 1)
          return
        }
        const lan = network === 'lan'
        if (err.type === 'peer-unavailable') {
          fail(lan ? `No LAN room with code ${code}. Check the code, and that the host made a LAN room.` : `No room with code ${code}. Check the code with the host.`)
        } else if (err.type === 'busy') {
          fail('A race is running in that room. Try again once it is back in the lobby.')
        } else if (err.type === 'full') {
          fail('That room is full. Eight runners is the limit.')
        } else if (snap.status !== 'lobby') {
          fail(
            err.message ??
              (getServers().signal
                ? `Could not reach the LUTANGAI server at ${getServers().signal}.`
                : 'Could not connect. Check your connection and try again.'),
          )
        }
      },
    })
  })
}

function syncClock() {
  pings = []
  if (pingBurstTimer) clearInterval(pingBurstTimer)
  if (pingSlowTimer) clearInterval(pingSlowTimer)
  let n = 0
  const send = () => {
    if (hostOpen) transport?.sendToHost({ type: 'ping', t0: Date.now(), ...(snap.ping !== null ? { rtt: snap.ping } : {}) } satisfies Msg)
  }
  send()
  pingBurstTimer = setInterval(() => {
    n++
    send()
    if (n >= 7) {
      if (pingBurstTimer) clearInterval(pingBurstTimer)
      pingBurstTimer = null
      pingSlowTimer = setInterval(send, 2500)
    }
  }, 150)
}

function reconnect(attempt: number) {
  const gen = sessionGen
  hostOpen = false
  if (transport) {
    transport.destroy()
    transport = null
  }
  if (retryTimer) clearTimeout(retryTimer)
  if (attempt >= RETRIES) {
    fail('Lost the connection to the host. Your race could not be rejoined.', true)
    return
  }
  set({ reconnecting: true })
  retryTimer = setTimeout(
    () => {
      if (gen !== sessionGen) return
      connectGuest(snap.code, snap.network, gen, true, attempt)
      retryTimer = setTimeout(() => {
        if (gen === sessionGen && snap.reconnecting && !hostOpen) reconnect(attempt + 1)
      }, 5000)
    },
    attempt === 0 ? 400 : 1500,
  )
}

function onGuestData(m: Msg) {
  if (m.type === 'pong') {
    pings.push({ t0: m.t0, host: m.host, t1: Date.now() })
    if (pings.length > 24) pings.shift()
    const est = clockOffset(pings)
    if (est) {
      offset = est.offset
      const rounded = Math.round(est.rtt)
      const q = qualityForPing(rounded)
      if (snap.ping === null || Math.abs(snap.ping - rounded) > 4 || snap.quality !== q) {
        set({ ping: rounded, quality: q })
      }
    }
  } else if (m.type === 'welcome') {
    if (retryTimer) clearTimeout(retryTimer)
    retryTimer = null
    set({ selfId: m.id, reconnecting: false })
    if (m.race && m.race.seed !== snap.race?.seed) {
      incomingSnapshots = []
      remote.clear()
      departed.clear()
      set({ race: m.race, settings: m.race.settings, rematch: [], racing: true })
    }
  } else if (m.type === 'roster') {
    if (timeout) clearTimeout(timeout)
    timeout = null
    set({
      status: 'lobby',
      members: m.members,
      settings: m.settings,
      rematch: m.rematch ?? [],
      away: m.away ?? [],
      racing: !!m.racing,
    })
  } else if (m.type === 'start') {
    incomingSnapshots = []
    remote.clear()
    departed.clear()
    set({ race: m.race, settings: m.race.settings, rematch: [], racing: true })
  } else if (m.type === 'snapshot') {
    if (!snap.race || m.seed !== snap.race.seed) return
    incomingSnapshots.push({ msg: m, at: typeof performance !== 'undefined' ? performance.now() : Date.now() })
    if (incomingSnapshots.length > 64) incomingSnapshots.shift()
  } else if (m.type === 'host-closed') {
    fail(m.reason || 'The host closed the room.', true)
  } else if (m.type === 'state') {
    if (!snap.race || m.seed !== snap.race.seed) return
    if (m.id === snap.selfId) return
    const at = performance.now()
    remote.set(m.id, { s: m.s, at })
    if (m.bots) for (const [id, s] of Object.entries(m.bots)) remote.set(id, { s, at })
  } else if (m.type === 'left') {
    if (m.id !== snap.selfId) departed.add(m.id)
  } else if (m.type === 'knock') {
    if (!snap.race || m.seed !== snap.race.seed) return
    if (m.target === snap.selfId) knocks.push({ target: m.target, by: m.by, skill: m.skill })
  } else if (m.type === 'full') {
    fail('That room is full. Eight runners is the limit.')
  } else if (m.type === 'busy') {
    fail('A race is running in that room. Try again once it is back in the lobby.')
  }
}

/* ---------------- both ---------------- */

export function updateProfile(name: string, charId: string) {
  const n = cleanName(name)
  const c = cleanChar(charId)
  profile = { name: n, charId: c }
  set({ members: snap.members.map((x) => (x.id === snap.selfId ? { ...x, name: n, charId: c } : x)) })
  if (snap.isHost) broadcastRoster()
  else if (hostOpen) transport?.sendToHost({ type: 'profile', name: n, charId: c } satisfies Msg)
}

export function setReady(ready: boolean) {
  if (snap.isHost || snap.status !== 'lobby') return
  set({ members: snap.members.map((x) => (x.id === snap.selfId ? { ...x, ready } : x)) })
  if (hostOpen) transport?.sendToHost({ type: 'ready', ready } satisfies Msg)
}

/** Guest: sends a local input command to the host for authoritative execution. */
export function sendInput(seed: number, seq: number, tick: number, action: InputAction, emote?: number) {
  if (snap.isHost || !hostOpen) return
  transport?.sendToHost({
    type: 'input',
    seed,
    seq,
    tick,
    action,
    ...(action === 'emote' ? { emote: emote ?? 0 } : {}),
  } satisfies Msg)
}

/** Host: broadcasts an authoritative simulation snapshot to all guests. */
export function sendSnapshot(msg: SnapshotMsg) {
  if (!snap.isHost) return
  hostTickRef = msg.tick
  transport?.broadcast(msg)
}

/** Host: drains queued validated guest inputs waiting to be simulated. */
export function takeGuestInputs() {
  const out = incomingInputs
  incomingInputs = []
  return out
}

/** Guest: drains queued authoritative snapshots received from the host. */
export function takeSnapshots() {
  const out = incomingSnapshots
  incomingSnapshots = []
  return out
}

/** Legacy state sender retained for compatibility. */
export function sendState(seed: number, id: string, s: NetState, bots?: Record<string, NetState>) {
  if (snap.isHost) {
    referee.check(id, s, hostRaceTime())
    const m: Msg = { type: 'state', seed, id, s, bots }
    transport?.broadcast(m)
  } else if (hostOpen) transport?.sendToHost({ type: 'state', seed, id, s } satisfies Msg)
}

export function retire() {
  const m: Msg = { type: 'left', id: snap.selfId }
  if (snap.isHost) {
    transport?.broadcast(m)
    markRaceOver()
  } else if (hostOpen) transport?.sendToHost(m)
}

export function sendKnock(seed: number, target: string, by: string, skill: SkillKind) {
  const m: Msg = { type: 'knock', seed, target, by, skill }
  if (snap.isHost) {
    const cId = guestConn.get(target)
    if (cId) transport?.sendToPeer(cId, m)
  } else if (hostOpen) transport?.sendToHost(m)
}

export function takeKnocks() {
  const k = knocks
  knocks = []
  return k
}

export function readRemote() {
  return { states: remote, departed }
}

export function leaveRoom() {
  const wasHost = snap.isHost && snap.status !== 'idle' && !!transport
  if (wasHost) {
    transport?.notifyHostClosed('The host closed the room.')
  }
  teardown(wasHost && transport?.kind === 'peerjs')
  set({
    status: 'idle',
    transport: null,
    isHost: false,
    code: '',
    selfId: '',
    members: [],
    error: null,
    closedReason: null,
    race: null,
    racing: false,
    network: snap.network,
    rematch: [],
    away: [],
    reconnecting: false,
    ping: null,
    quality: null,
    rejected: 0,
  })
}

export function clearError() {
  set({ status: 'idle', error: null, closedReason: null })
}
