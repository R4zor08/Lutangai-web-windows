import { CHUNK_W } from '../game/constants'
import { getMap, TRACKS, type Difficulty, type TrackLevel } from '../game/data'
import type { NetState, OnlineRunner, RaceLength, RaceStyle, SkillKind } from '../game/race'

/**
 * The room protocol (v3): input-based host-authoritative simulation messages,
 * strict shape checks, InputGuard rate/sequence/tick bounds, and connection
 * quality helpers. Kept free of WebRTC/WebSocket and the DOM so the same code
 * runs in the browser, Node server, and automated tests.
 */

export type ConnectionQuality = 'good' | 'fair' | 'poor'

export function qualityForPing(pingMs: number | null | undefined): ConnectionQuality | null {
  if (pingMs === null || pingMs === undefined || !Number.isFinite(pingMs)) return null
  if (pingMs <= 60) return 'good'
  if (pingMs <= 140) return 'fair'
  return 'poor'
}

export type Member = {
  id: string
  name: string
  charId: string
  host: boolean
  ready?: boolean
  ping?: number | null
  quality?: ConnectionQuality | null
}

export type RoomSettings = {
  mode: 'solo' | 'endless'
  mapId: string
  length: RaceLength
  bots: number
  difficulty: Difficulty
  /** how hard the track itself is, for everyone */
  track?: TrackLevel
  /** knock-up skill orbs on the track */
  skills?: boolean
  /** Arcade or the pure Classic Gravity Race */
  style?: RaceStyle
}

export type RaceStart = {
  seed: number
  settings: RoomSettings
  humans: OnlineRunner[]
  bots: OnlineRunner[]
  /** host-clock ms when the lineup begins; every device counts down from it */
  startAt?: number
}

export type InputAction = 'switch' | 'sprint' | 'skill' | 'emote'

export type InputMsg = {
  type: 'input'
  seed: number
  seq: number
  tick: number
  action: InputAction
  emote?: number
}

export type RacerAuthState = {
  id: string
  x: number
  y: number
  vy: number
  g: 1 | -1
  grounded: boolean
  airSwitch: boolean
  blocked: boolean
  blockedTime: number
  zoneX: number
  dead: boolean
  cause: '' | 'spike' | 'fall' | 'trapped'
  respawnTimer: number
  protect: number
  finished: boolean
  finishTime: number | null
  eliminated: boolean
  eliminatedAt: number | null
  bestX: number
  lastCheckpoint: number
  lastDeathCp: number
  cpDeaths: number
  switches: number
  deaths: number
  perfects: number
  boost: number
  meter: number
  sprint: number
  overdrive: boolean
  stumble: number
  padX: number
  orbX: number
  skill: SkillKind | null
  knock: number
  emote: number
  emoteN: number
}

export type SnapshotEvent =
  | { type: 'cast'; id: string; skill: SkillKind; targets: string[] }
  | { type: 'knockup'; id: string; by: string; skill: SkillKind }
  | { type: 'bump'; id: string; target: string }
  | { type: 'knockout'; id: string }

export type SnapshotMsg = {
  type: 'snapshot'
  seed: number
  tick: number
  ack: Record<string, number>
  chaseX: number
  nextKnock: number
  over: boolean
  racers: RacerAuthState[]
  events?: SnapshotEvent[]
}

export type HostClosedMsg = {
  type: 'host-closed'
  reason?: string
}

export type Msg =
  | { type: 'hello'; name: string; charId: string; token?: string; v?: number }
  | { type: 'welcome'; id: string; race: RaceStart | null }
  | { type: 'profile'; name: string; charId: string }
  | { type: 'ready'; ready: boolean }
  | { type: 'roster'; members: Member[]; settings: RoomSettings; rematch?: string[]; away?: string[]; racing?: boolean }
  | { type: 'rematch' }
  | { type: 'start'; race: RaceStart }
  | InputMsg
  | SnapshotMsg
  | HostClosedMsg
  | { type: 'state'; seed: number; id: string; s: NetState; bots?: Record<string, NetState> }
  | { type: 'left'; id: string }
  | { type: 'knock'; seed: number; target: string; by: string; skill: SkillKind }
  | { type: 'ping'; t0: number; rtt?: number }
  | { type: 'pong'; t0: number; host: number }
  | { type: 'full' }
  | { type: 'busy' }

/** Bumped when the protocol changes in a way older clients cannot follow. */
export const PROTOCOL_VERSION = 3

const CHAR_IDS = new Set(['ember', 'dash', 'leaf', 'spark', 'mist', 'rush', 'pixie', 'wave'])
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isInt = (v: unknown): v is number => isNum(v) && Number.isInteger(v)
const isStr = (v: unknown, max = 64): v is string => typeof v === 'string' && v.length <= max
const isId = (v: unknown) => isStr(v, 80) && (v as string).length > 0
const isBool = (v: unknown): v is boolean => typeof v === 'boolean'
const optNum = (v: unknown) => v === undefined || v === null || isNum(v)
const isQuality = (v: unknown) => v === 'good' || v === 'fair' || v === 'poor'

/** True when `s` has the shape and ranges of a runner's legacy state. Rejects NaN, Infinity and absurd values. */
export function isNetState(s: unknown): s is NetState {
  if (!isObj(s)) return false
  if (!isNum(s.x) || s.x < -1000 || s.x > 5_000_000) return false
  if (!isNum(s.y) || s.y < -400 || s.y > 900) return false
  if (s.g !== 1 && s.g !== -1) return false
  if (!isBool(s.grounded) || !isBool(s.dead) || !isBool(s.finished) || !isBool(s.eliminated)) return false
  if (!optNum(s.finishTime) || !optNum(s.eliminatedAt)) return false
  if (isNum(s.finishTime) && (s.finishTime < 0 || s.finishTime > 36000)) return false
  if (!isNum(s.bestX) || !isNum(s.switches) || !isNum(s.deaths)) return false
  if (s.switches < 0 || s.deaths < 0 || s.switches > 100000 || s.deaths > 1000) return false
  if (s.sprint !== undefined && s.sprint !== 0 && s.sprint !== 1 && s.sprint !== 2) return false
  if (s.emote !== undefined && (!isNum(s.emote) || s.emote < -1 || s.emote > 3)) return false
  if (s.emoteN !== undefined && !isNum(s.emoteN)) return false
  if (s.ku !== undefined && s.ku !== 0 && s.ku !== 1) return false
  return true
}

/** True when `r` has the full bounded shape of an authoritative racer state snapshot. */
export function isRacerAuthState(r: unknown): r is RacerAuthState {
  if (!isObj(r)) return false
  if (!isId(r.id)) return false
  if (!isNum(r.x) || r.x < -1000 || r.x > 5_000_000) return false
  if (!isNum(r.y) || r.y < -500 || r.y > 1000) return false
  if (!isNum(r.vy) || r.vy < -3000 || r.vy > 3000) return false
  if (r.g !== 1 && r.g !== -1) return false
  if (!isBool(r.grounded) || !isBool(r.airSwitch) || !isBool(r.blocked)) return false
  if (!isNum(r.blockedTime) || r.blockedTime < 0 || r.blockedTime > 60) return false
  if (!isNum(r.zoneX)) return false
  if (!isBool(r.dead) || !isBool(r.finished) || !isBool(r.eliminated)) return false
  if (r.cause !== '' && r.cause !== 'spike' && r.cause !== 'fall' && r.cause !== 'trapped') return false
  if (!isNum(r.respawnTimer) || r.respawnTimer < -1 || r.respawnTimer > 10) return false
  if (!isNum(r.protect) || r.protect < -1 || r.protect > 10) return false
  if (!optNum(r.finishTime) || !optNum(r.eliminatedAt)) return false
  if (isNum(r.finishTime) && (r.finishTime < 0 || r.finishTime > 36000)) return false
  if (!isNum(r.bestX) || !isNum(r.lastCheckpoint) || !isNum(r.lastDeathCp) || !isNum(r.cpDeaths)) return false
  if (!isNum(r.switches) || r.switches < 0 || r.switches > 100000) return false
  if (!isNum(r.deaths) || r.deaths < 0 || r.deaths > 1000) return false
  if (!isNum(r.perfects) || r.perfects < 0 || r.perfects > 100000) return false
  if (!isNum(r.boost) || r.boost < 0 || r.boost > 10) return false
  if (!isNum(r.meter) || r.meter < 0 || r.meter > 1.001) return false
  if (!isNum(r.sprint) || r.sprint < 0 || r.sprint > 10) return false
  if (!isBool(r.overdrive)) return false
  if (!isNum(r.stumble) || r.stumble < 0 || r.stumble > 10) return false
  if (!isNum(r.padX) || !isNum(r.orbX)) return false
  if (r.skill !== null && r.skill !== 'uppercut' && r.skill !== 'quake') return false
  if (!isNum(r.knock) || r.knock < 0 || r.knock > 10) return false
  if (!isNum(r.emote) || r.emote < -1 || r.emote > 3) return false
  if (!isNum(r.emoteN) || r.emoteN < 0) return false
  return true
}

function isSnapshotEvent(v: unknown): v is SnapshotEvent {
  if (!isObj(v) || typeof v.type !== 'string') return false
  switch (v.type) {
    case 'cast':
      return (
        isId(v.id) &&
        (v.skill === 'uppercut' || v.skill === 'quake') &&
        Array.isArray(v.targets) &&
        v.targets.length <= 8 &&
        v.targets.every(isId)
      )
    case 'knockup':
      return isId(v.id) && isStr(v.by, 24) && (v.skill === 'uppercut' || v.skill === 'quake')
    case 'bump':
      return isId(v.id) && isId(v.target)
    case 'knockout':
      return isId(v.id)
    default:
      return false
  }
}

function isSettings(v: unknown): v is RoomSettings {
  if (!isObj(v)) return false
  if (v.mode !== 'solo' && v.mode !== 'endless') return false
  if (!isStr(v.mapId, 40)) return false
  if (v.length !== 'short' && v.length !== 'standard' && v.length !== 'long') return false
  if (!isNum(v.bots) || v.bots < 0 || v.bots > 7) return false
  if (!['easy', 'normal', 'hard', 'expert'].includes(v.difficulty as string)) return false
  if (v.track !== undefined && !['easy', 'normal', 'hard', 'insane'].includes(v.track as string)) return false
  if (v.skills !== undefined && !isBool(v.skills)) return false
  if (v.style !== undefined && v.style !== 'arcade' && v.style !== 'gravity') return false
  return true
}

const isRunner = (v: unknown): v is OnlineRunner => isObj(v) && isId(v.id) && isStr(v.name, 24) && isStr(v.charId, 16)

function isRaceStart(v: unknown): v is RaceStart {
  if (!isObj(v)) return false
  if (!isNum(v.seed) || !isSettings(v.settings)) return false
  if (!Array.isArray(v.humans) || v.humans.length > 8 || !v.humans.every(isRunner)) return false
  if (!Array.isArray(v.bots) || v.bots.length > 8 || !v.bots.every(isRunner)) return false
  if (v.startAt !== undefined && !isNum(v.startAt)) return false
  return true
}

function isMember(x: unknown): x is Member {
  if (!isObj(x)) return false
  if (!isId(x.id) || !isStr(x.name, 24) || !isStr(x.charId, 16) || !isBool(x.host)) return false
  if (x.ready !== undefined && !isBool(x.ready)) return false
  if (x.ping !== undefined && x.ping !== null && (!isNum(x.ping) || x.ping < 0 || x.ping > 60000)) return false
  if (x.quality !== undefined && x.quality !== null && !isQuality(x.quality)) return false
  return true
}

/**
 * Parses one message off the wire. Anything that is not exactly a known message
 * comes back null and is dropped: no partial objects reach the game.
 */
export function parseMsg(raw: unknown): Msg | null {
  if (!isObj(raw) || typeof raw.type !== 'string') return null
  const m = raw
  switch (m.type) {
    case 'hello':
      return isStr(m.name, 40) && isStr(m.charId, 16) && (m.token === undefined || isStr(m.token, 80)) ? (m as Msg) : null
    case 'welcome':
      return isId(m.id) && (m.race === null || isRaceStart(m.race)) ? (m as Msg) : null
    case 'profile':
      return isStr(m.name, 40) && isStr(m.charId, 16) ? (m as Msg) : null
    case 'ready':
      return isBool(m.ready) ? (m as Msg) : null
    case 'roster':
      return Array.isArray(m.members) && m.members.length <= 8 && m.members.every(isMember) && isSettings(m.settings)
        ? (m as Msg)
        : null
    case 'rematch':
    case 'full':
    case 'busy':
      return m as Msg
    case 'host-closed':
      return m.reason === undefined || isStr(m.reason, 200) ? (m as Msg) : null
    case 'start':
      return isRaceStart(m.race) ? (m as Msg) : null
    case 'input': {
      if (!isNum(m.seed)) return null
      if (!isInt(m.seq) || m.seq < 1 || m.seq > 10_000_000) return null
      if (!isInt(m.tick) || m.tick < 0 || m.tick > 10_000_000) return null
      if (m.action !== 'switch' && m.action !== 'sprint' && m.action !== 'skill' && m.action !== 'emote') return null
      if (m.action === 'emote' && (!isInt(m.emote) || m.emote < 0 || m.emote > 3)) return null
      if (m.action !== 'emote' && m.emote !== undefined) return null
      return m as Msg
    }
    case 'snapshot': {
      if (!isNum(m.seed) || !isInt(m.tick) || m.tick < 0 || m.tick > 10_000_000) return null
      if (!isNum(m.chaseX) || !isNum(m.nextKnock) || !isBool(m.over)) return null
      if (!isObj(m.ack)) return null
      const ackEntries = Object.entries(m.ack)
      if (ackEntries.length > 8 || !ackEntries.every(([k, v]) => isId(k) && isInt(v) && v >= 0)) return null
      if (!Array.isArray(m.racers) || m.racers.length === 0 || m.racers.length > 8 || !m.racers.every(isRacerAuthState)) return null
      if (m.events !== undefined) {
        if (!Array.isArray(m.events) || m.events.length > 32 || !m.events.every(isSnapshotEvent)) return null
      }
      return m as Msg
    }
    case 'state': {
      if (!isNum(m.seed) || !isId(m.id) || !isNetState(m.s)) return null
      if (m.bots !== undefined) {
        if (!isObj(m.bots)) return null
        const entries = Object.entries(m.bots)
        if (entries.length > 8 || !entries.every(([k, s]) => k.startsWith('bot-') && isNetState(s))) return null
      }
      return m as Msg
    }
    case 'left':
      return isId(m.id) ? (m as Msg) : null
    case 'knock':
      return isNum(m.seed) && isId(m.target) && isStr(m.by, 24) && (m.skill === 'uppercut' || m.skill === 'quake') ? (m as Msg) : null
    case 'ping':
      return isNum(m.t0) && (m.rtt === undefined || (isNum(m.rtt) && m.rtt >= 0 && m.rtt <= 60000)) ? (m as Msg) : null
    case 'pong':
      return isNum(m.t0) && isNum(m.host) ? (m as Msg) : null
    default:
      return null
  }
}

/** A name as the room shows it: trimmed, 12 characters, never empty. */
export function cleanName(name: string) {
  return name.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 12) || 'Runner'
}

export function cleanChar(id: string) {
  return CHAR_IDS.has(id) ? id : 'ember'
}

// ---------- host input validation & legacy fairness ----------------------------------

export const INPUT_TICK_LEAD = 10
export const INPUT_TICK_LAG = 24
export const INPUT_MAX_PER_SEC = 28
export const INPUT_STRIKE_LIMIT = 40

type InputTrack = {
  lastSeq: number
  recentAt: number[]
  strikes: number
}

/**
 * Host-side guard for incoming guest InputMsgs. Rejects non-monotonic sequences,
 * inputs far outside the current host simulation tick window, and input flooding.
 */
export class InputGuard {
  private tracks = new Map<string, InputTrack>()

  accept(id: string, msg: InputMsg, hostTick: number, nowMs: number): Verdict {
    let t = this.tracks.get(id)
    if (!t) {
      t = { lastSeq: 0, recentAt: [], strikes: 0 }
      this.tracks.set(id, t)
    }
    if (msg.seq <= t.lastSeq) {
      t.strikes++
      return { ok: false, reason: 'stale seq' }
    }
    if (msg.tick < hostTick - INPUT_TICK_LAG || msg.tick > hostTick + INPUT_TICK_LEAD) {
      t.strikes++
      return { ok: false, reason: 'tick out of window' }
    }
    const cutoff = nowMs - 1000
    while (t.recentAt.length > 0 && t.recentAt[0] < cutoff) t.recentAt.shift()
    if (t.recentAt.length >= INPUT_MAX_PER_SEC) {
      t.strikes++
      return { ok: false, reason: 'input rate exceeded' }
    }
    t.lastSeq = msg.seq
    t.recentAt.push(nowMs)
    return { ok: true }
  }

  strikes(id: string): number {
    return this.tracks.get(id)?.strikes ?? 0
  }

  lastSeq(id: string): number {
    return this.tracks.get(id)?.lastSeq ?? 0
  }

  reset(): void {
    this.tracks.clear()
  }
}

/** What the host knows about a race, to judge what runners report. */
export type RaceRules = {
  /** fastest a runner can legally move, px/s, with every boost stacked */
  maxSpeed: number
  /** x of the finish line, or null in endless */
  finishX: number | null
  /** fastest anyone could legally finish, race seconds */
  minFinishTime: number
  /** skills can be fired at all */
  skills: boolean
}

/** Most gravity switches a human can physically make per second, with slack for a burst. */
export const MAX_SWITCH_RATE = 12
/** Shortest gap the host accepts between two knock-up casts from the same runner, seconds. */
export const MIN_KNOCK_GAP = 1.1

const START_X = 72

export function raceRules(settings: RoomSettings): RaceRules {
  const map = getMap(settings.mode === 'endless' ? 'endless-run' : settings.mapId)
  const track = TRACKS[settings.track ?? 'normal']
  const arcade = settings.style !== 'gravity'
  const base = map.endless ? 290 * track.speed : map.speed * track.speed
  // Overdrive caps the stacked multiplier at 1.6; Classic Gravity has none
  const maxSpeed = base * (arcade ? 1.6 : 1)
  if (map.endless) return { maxSpeed, finishX: null, minFinishTime: Infinity, skills: arcade && settings.skills !== false }
  const scale = settings.length === 'short' ? 0.5 : settings.length === 'long' ? 1.5 : 1
  const total = Math.max(6, Math.round(map.chunks * scale))
  const finishX = total * CHUNK_W + 224
  // a perfect run at top speed the whole way, less a margin for clock jitter
  const minFinishTime = ((finishX - START_X) / maxSpeed) * 0.97
  return { maxSpeed, finishX, minFinishTime, skills: arcade && settings.skills !== false }
}

export type Verdict = { ok: true } | { ok: false; reason: string }

type Track = { s: NetState; at: number; strikes: number; lastKnock: number; lastSkill?: SkillKind }

/**
 * Legacy state-level referee retained for backwards-compatible unit checks.
 * Live v3 rooms run input-based host-authoritative simulation guarded by InputGuard.
 */
export class Referee {
  private runners = new Map<string, Track>()
  constructor(public rules: RaceRules) {}

  /** `now` is the shared race clock in seconds. */
  check(id: string, s: NetState, now: number): Verdict {
    const prev = this.runners.get(id)
    const v = this.judge(prev, s, now)
    if (!v.ok) {
      if (prev) prev.strikes++
      else this.runners.set(id, { s: { ...s, x: START_X, bestX: START_X, switches: 0, finished: false, finishTime: null }, at: now, strikes: 1, lastKnock: -Infinity })
      return v
    }
    this.runners.set(id, { s, at: now, strikes: prev?.strikes ?? 0, lastKnock: prev?.lastKnock ?? -Infinity })
    return v
  }

  private judge(prev: Track | undefined, s: NetState, now: number): Verdict {
    const r = this.rules
    if (s.finished) {
      if (r.finishX === null) return { ok: false, reason: 'finish in endless' }
      if (s.finishTime === null || s.finishTime < r.minFinishTime) return { ok: false, reason: 'finish too fast' }
      if (s.bestX < r.finishX - 4) return { ok: false, reason: 'finish before the line' }
      if (prev?.s.finished && prev.s.finishTime !== s.finishTime) return { ok: false, reason: 'finish time changed' }
    }
    if (!prev) {
      // the first state of a race must sit near the start
      if (s.bestX > START_X + r.maxSpeed * Math.max(1, now) * 1.15 + 64) return { ok: false, reason: 'first state too far' }
      return { ok: true }
    }
    if (prev.s.eliminated && !s.eliminated) return { ok: false, reason: 'back from elimination' }
    if (prev.s.finished && !s.finished) return { ok: false, reason: 'unfinished' }
    const dt = Math.max(0.05, now - prev.at)
    // best distance only ever grows, and never faster than the top legal speed
    if (s.bestX + 1 < prev.s.bestX) return { ok: false, reason: 'distance went backwards' }
    const allowed = r.maxSpeed * dt * 1.15 + 48
    if (s.bestX - prev.s.bestX > allowed) return { ok: false, reason: 'too fast' }
    if (s.switches < prev.s.switches) return { ok: false, reason: 'switch count went backwards' }
    if (s.switches - prev.s.switches > MAX_SWITCH_RATE * dt + 2) return { ok: false, reason: 'switching too fast' }
    if (s.deaths < prev.s.deaths) return { ok: false, reason: 'deaths went backwards' }
    if (!s.dead && !s.finished && s.x > s.bestX + 1) return { ok: false, reason: 'ahead of own best' }
    return { ok: true }
  }

  /** A knock-up a runner claims to have landed. Rate-limited, allows multi-target Quake bursts. */
  checkKnock(by: string, now: number, skill: SkillKind = 'uppercut'): Verdict {
    if (!this.rules.skills) return { ok: false, reason: 'skills off' }
    const t = this.runners.get(by)
    if (!t) return { ok: false, reason: 'unknown runner' }
    if (t.s.dead || t.s.eliminated || t.s.finished) return { ok: false, reason: 'cannot cast now' }
    if (skill === 'quake' && t.lastSkill === 'quake' && now - t.lastKnock < 0.2) {
      return { ok: true }
    }
    if (now - t.lastKnock < MIN_KNOCK_GAP) return { ok: false, reason: 'knock spam' }
    t.lastKnock = now
    t.lastSkill = skill
    return { ok: true }
  }

  strikes(id: string) {
    return this.runners.get(id)?.strikes ?? 0
  }

  /** The last accepted state for a runner, for authoritative rankings. */
  accepted(id: string): NetState | null {
    return this.runners.get(id)?.s ?? null
  }

  reset(rules?: RaceRules) {
    if (rules) this.rules = rules
    this.runners.clear()
  }
}

/** Rejected states a guest may send before the host retires them from the race. */
export const STRIKE_LIMIT = 40

/**
 * Final order from accepted states only: finishers by validated finish time, then
 * everyone else by distance. Ties on finish time go to the runner further past the line.
 */
export function authoritativeOrder(states: { id: string; s: NetState }[]): string[] {
  return [...states]
    .sort((a, b) => {
      const fa = a.s.finished && a.s.finishTime !== null
      const fb = b.s.finished && b.s.finishTime !== null
      if (fa && fb) return (a.s.finishTime as number) - (b.s.finishTime as number) || b.s.bestX - a.s.bestX
      if (fa !== fb) return fa ? -1 : 1
      if (a.s.eliminated !== b.s.eliminated) return a.s.eliminated ? 1 : -1
      return b.s.bestX - a.s.bestX
    })
    .map((x) => x.id)
}

// ---------- clock ------------------------------------------------------------------

/**
 * Estimates the host's clock from ping round trips: the offset from the sample
 * with the shortest round trip, the one least skewed by network delay.
 */
export function clockOffset(samples: { t0: number; host: number; t1: number }[]): { offset: number; rtt: number } | null {
  let best: { offset: number; rtt: number } | null = null
  for (const s of samples) {
    const rtt = s.t1 - s.t0
    if (rtt < 0) continue
    const offset = s.host + rtt / 2 - s.t1
    if (!best || rtt < best.rtt) best = { offset, rtt }
  }
  return best
}

/**
 * Where a synchronised race is on a device whose clock reads `now` (host time, ms).
 * Every device runs the same lineup and lights from `startAt`, so they reach GO
 * together however late each one mounted the race.
 */
export function racePhase(now: number, startAt: number, lineup: number): { phaseT: number; lights: number; raceTime: number } {
  const phaseT = Math.max(0, (now - startAt) / 1000)
  const lp = phaseT - lineup
  const lights = lp < 0.6 ? 0 : Math.min(4, Math.floor((lp - 0.6) / 0.7) + 1)
  return { phaseT, lights, raceTime: Math.max(0, lp - GO_AFTER) }
}

/** The start-line lineup before the lights, seconds. */
export const LINEUP_TIME = 2.6

/** Seconds from the end of the lineup to GO: a beat, then three lights 0.7s apart. */
export const GO_AFTER = 0.6 + 3 * 0.7
