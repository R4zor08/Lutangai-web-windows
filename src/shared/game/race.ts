import { createBrain, updateBrain, type Brain, type ThinkBudget } from './ai'
import { CEIL_Y, CHUNK_W, DT, FLOOR_Y, RUNNER_H, RUNNER_W, START_X, TRAP_TIME } from './constants'
import { AI_NAMES, AI_PROFILES, CHARACTERS, type Difficulty, type TrackLevel } from './data'
import { geoAt, lessonAt, LESSONS, speedAt, type Level } from './level'
import { doSwitch, makeBody, moverY, spikeCycle, stepBody, type Body } from './physics'
import { createRng, hashSeed } from './rng'
import type { InputAction, RacerAuthState, SnapshotEvent, SnapshotMsg } from '../net/protocol'

export type GameMode = 'solo' | 'practice' | 'endless' | 'tournament' | 'tutorial' | 'online'

/** A runner in an online race, as the host lists it in the start message. */
export type OnlineRunner = { id: string; name: string; charId: string }

/**
 * Online race lineup. The host authoritatively simulates every human and bot racer
 * from validated inputs and emits snapshots; guests predict their own runner,
 * reconcile against host snapshots, and interpolate remote racers smoothly.
 */
export type OnlineLineup = {
  localId: string
  isHost: boolean
  humans: OnlineRunner[]
  bots: OnlineRunner[]
  /** host-clock ms when the lineup begins: every device counts the lights and the race clock from it */
  startAt?: number
}

/** One runner's state as it travels between devices (legacy compact shape). */
export type NetState = {
  x: number
  y: number
  g: 1 | -1
  grounded: boolean
  dead: boolean
  finished: boolean
  finishTime: number | null
  eliminated: boolean
  eliminatedAt: number | null
  bestX: number
  switches: number
  deaths: number
  sprint?: 0 | 1 | 2
  emote?: number
  emoteN?: number
  ku?: 0 | 1
}

export type SkillKind = 'uppercut' | 'quake'
export const SKILLS: Record<SkillKind, { name: string; text: string }> = {
  uppercut: { name: 'Uppercut', text: 'Launches the nearest runner ahead' },
  quake: { name: 'Quake', text: 'Launches every runner close to you' },
}
export const KNOCK_TIME = 0.65
const KNOCK_VY = 380
const KNOCK_SPEED = 0.72
export const UPPERCUT_RANGE = 280
export const QUAKE_RANGE = 110
const ORB_R = 8
export const INTERP_TICKS = 3
export const MAX_EXTRAP_TICKS = 9

export type RuleSet = 'classic' | 'elimination' | 'knockout' | 'chase'
export type RaceStyle = 'arcade' | 'gravity'
export const RACE_STYLES: Record<RaceStyle, { label: string; text: string }> = {
  gravity: { label: 'Classic Gravity', text: 'Run, flip, survive. No sprint, pads, bumps or skills: every runner is exactly as fast.' },
  arcade: { label: 'Arcade', text: 'Sprint meter, boost pads, slipstream, perfect-flip boosts and knock-up orbs.' },
}
export const KNOCK_EVERY = 20
export const LIVES = 3
/** Competitive death → respawn delay (exactly half a second). */
export const RESPAWN_DELAY = 0.5
export const RESPAWN_DELAY_INSTANT = 0.35
/** I-frames at official GO so countdown/start hazards cannot eat lives. */
export const START_PROTECT = 1.5
/** I-frames after a mid-race respawn. */
export const RESPAWN_PROTECT = 1.6
export type RaceLength = 'short' | 'standard' | 'long'

export type RaceConfig = {
  mode: GameMode
  mapId: string
  characterId: string
  nickname: string
  aiCount: number
  difficulty: Difficulty
  length: RaceLength
  rules: RuleSet
  track: TrackLevel
  checkpoints: boolean
  rounds: number
  nameSeed?: number
  practiceSpeed: number
  invincible: boolean
  skills?: boolean
  style?: RaceStyle
  online?: OnlineLineup | null
}

export const DEFAULT_CONFIG: RaceConfig = {
  mode: 'solo',
  mapId: 'first-run',
  characterId: 'ember',
  nickname: 'Runner',
  aiCount: 5,
  difficulty: 'normal',
  length: 'standard',
  rules: 'classic',
  track: 'normal',
  checkpoints: true,
  rounds: 3,
  practiceSpeed: 1,
  invincible: false,
  skills: true,
  style: 'arcade',
  online: null,
}

export const LENGTH_SCALE: Record<RaceLength, number> = { short: 0.5, standard: 1, long: 1.5 }

export type Racer = {
  id: string
  name: string
  charId: string
  color: string
  isPlayer: boolean
  ai: boolean
  remote: boolean
  left: boolean
  brain: Brain | null
  body: Body
  finished: boolean
  finishTime: number | null
  eliminated: boolean
  eliminatedAt: number | null
  respawnTimer: number
  protect: number
  deaths: number
  switches: number
  anim: number
  flipAge: number
  lastCheckpoint: number
  lastDeathCp: number
  bestX: number
  boost: number
  perfects: number
  meter: number
  sprint: number
  slip: boolean
  overdrive: boolean
  stumble: number
  emote: number
  emoteN: number
  padX: number
  cpDeaths: number
  skill: SkillKind | null
  orbX: number
  knock: number
  lastSwitchTick: number
}

export const AI_STEP_BUDGET = 6000

export const SPRINT_COST = 0.5
export const SPRINT_TIME = 1.6
export const SPRINT_SPEED = 1.25
export const SLIP_SPEED = 1.04
export const PAD_BOOST = 0.8
export const OVERDRIVE_TIME = 3
export const OVERDRIVE_SPEED = 1.4
export const CHAIN_ADD = 0.5
const CHAIN_MAX = 4
const SLING_BOOST = 1
const STUMBLE_TIME = 0.6
const STUMBLE_SPEED = 0.8
const FILL = { perfect: 0.3, pad: 0.1, clean: 0.2, slip: 0.14 }

export const PERFECT_WINDOW = 0.13
export const PERFECT_BOOST = 1
export const BOOST_SPEED = 1.12

export type RaceEvent =
  | { type: 'perfect'; racer: Racer }
  | { type: 'sprint'; racer: Racer; overdrive: boolean; sling: boolean }
  | { type: 'chain'; racer: Racer }
  | { type: 'emote'; racer: Racer; emote: number }
  | { type: 'bump'; racer: Racer; target: Racer }
  | { type: 'pad'; racer: Racer }
  | { type: 'knockout'; racer: Racer }
  | { type: 'switch'; racer: Racer; air?: boolean }
  | { type: 'land'; racer: Racer }
  | { type: 'death'; racer: Racer }
  | { type: 'respawn'; racer: Racer }
  | { type: 'checkpoint'; racer: Racer }
  | { type: 'finish'; racer: Racer; position: number }
  | { type: 'eliminated'; racer: Racer }
  | { type: 'orb'; racer: Racer; skill: SkillKind }
  | { type: 'cast'; racer: Racer; skill: SkillKind; targets: Racer[] }
  | { type: 'knockup'; racer: Racer; by: string; skill: SkillKind }

export type Standing = {
  id: string
  name: string
  charId: string
  isPlayer: boolean
  isAI: boolean
  position: number
  finished: boolean
  finishTime: number | null
  eliminated: boolean
  distance: number
  switches: number
  deaths: number
  points: number
  perfects?: number
}

type BufferedInput = { seq: number; tick: number; action: InputAction; emote?: number }
type InterpSample = { tick: number; at: number; s: RacerAuthState }

const r3 = (v: number) => Math.round(v * 1000) / 1000

function authDiverged(pred: RacerAuthState | undefined, auth: RacerAuthState): boolean {
  if (!pred) return true
  if (Math.abs(pred.x - auth.x) > 1.5 || Math.abs(pred.y - auth.y) > 1.5) return true
  if (pred.g !== auth.g || pred.dead !== auth.dead || pred.finished !== auth.finished || pred.eliminated !== auth.eliminated) return true
  if (pred.deaths !== auth.deaths || pred.switches !== auth.switches) return true
  if ((pred.knock > 0) !== (auth.knock > 0) || pred.skill !== auth.skill || pred.overdrive !== auth.overdrive) return true
  if ((pred.sprint > 0) !== (auth.sprint > 0) || (pred.stumble > 0) !== (auth.stumble > 0)) return true
  return false
}

export class Race {
  level: Level
  config: RaceConfig
  racers: Racer[] = []
  tick = 0
  time = 0
  running = false
  over = false
  finishOrder: Racer[] = []
  eliminationOrder: Racer[] = []
  events: RaceEvent[] = []
  playerDoneAt: number | null = null
  /** After local/human done: lead bestX among active racers (stuck detection). */
  private postDoneLeadBestX: number | null = null
  private postDoneStallSince: number | null = null
  static readonly POST_DONE_MAX_WAIT = 45
  static readonly POST_DONE_STALL_LIMIT = 6
  /** Optional finish-lifecycle probe sink. */
  debugFinishLog: ((message: string) => void) | null = null
  nextKnock = KNOCK_EVERY
  chaseX = START_X - 260
  /** true when this device is an online guest running prediction + reconciliation */
  predMode = false
  /** true while rolling back and replaying unacknowledged guest inputs (suppresses duplicate SFX/particles) */
  replaying = false
  /** when true, RaceView advances sprite anim & flipAge off wall-clock dt rather than simulation steps */
  decoupledVisuals = false

  private targets = new Map<string, { s: NetState; at: number }>()
  private interpBuf = new Map<string, InterpSample[]>()
  private guestInputs = new Map<string, BufferedInput[]>()
  private lastAck: Record<string, number> = {}
  private pendingSnapEvents: SnapshotEvent[] = []
  private pendingInputs: BufferedInput[] = []
  private nextInputSeq = 1
  private predHistory = new Map<number, RacerAuthState>()
  private lastAppliedSnapTick = -1
  private latestRemoteTick = 0
  private estHostTickAt = 0

  lesson = -1
  plannedFinishX: number | null = null
  thinkBudget: ThinkBudget = { left: 0 }

  constructor(level: Level, config: RaceConfig) {
    this.level = level
    this.config = config
    if (config.online) {
      this.buildOnline(config, config.online)
      return
    }
    const rng = createRng(hashSeed(config.nameSeed ?? level.seed, 'lineup'))
    const others = CHARACTERS.filter((c) => c.id !== config.characterId)
    const names = [...AI_NAMES].sort(() => rng.next() - 0.5)
    const player = CHARACTERS.find((c) => c.id === config.characterId) ?? CHARACTERS[0]
    const count = config.mode === 'practice' ? 0 : config.mode === 'tutorial' ? 1 : config.aiCount
    this.racers.push(this.makeRacer('you', config.nickname || 'YOU', player.id, player.color, null))
    for (let i = 0; i < Math.min(7, count); i++) {
      const c = others[i % others.length]
      const diff: Difficulty = config.mode === 'tutorial' ? 'easy' : config.difficulty
      const rivalName = config.mode === 'tutorial' ? 'Bolt' : names[i % names.length]
      this.racers.push(this.makeRacer(`ai-${i}`, rivalName, c.id, c.color, createBrain(diff, hashSeed(level.seed, 'ai', i))))
    }
  }

  private buildOnline(config: RaceConfig, o: OnlineLineup) {
    this.predMode = !o.isHost
    const me = o.humans.find((h) => h.id === o.localId)
    const meChar = CHARACTERS.find((c) => c.id === (me?.charId ?? config.characterId)) ?? CHARACTERS[0]
    this.racers.push(this.makeRacer(o.localId, me?.name ?? config.nickname, meChar.id, meChar.color, null))
    for (const h of o.humans) {
      if (h.id === o.localId) continue
      const c = CHARACTERS.find((ch) => ch.id === h.charId) ?? CHARACTERS[0]
      const r = this.makeRacer(h.id, h.name, c.id, c.color, null)
      r.isPlayer = false
      // On the host, all humans are simulated authoritatively from inputs; on guests, remotes are interpolated
      r.remote = !o.isHost
      this.racers.push(r)
    }
    o.bots.forEach((b, i) => {
      const c = CHARACTERS.find((ch) => ch.id === b.charId) ?? CHARACTERS[0]
      const brain = o.isHost ? createBrain(config.difficulty, hashSeed(this.level.seed, 'ai', i)) : null
      const r = this.makeRacer(b.id, b.name, c.id, c.color, brain)
      r.isPlayer = false
      r.ai = true
      r.remote = !o.isHost
      this.racers.push(r)
    })
  }

  private emit(ev: RaceEvent) {
    if (!this.replaying) this.events.push(ev)
  }

  private emitNetEvent(ev: SnapshotEvent) {
    if (this.config.online?.isHost) {
      this.pendingSnapEvents.push(ev)
    }
  }

  /** Advance visual-only timers (sprite walk cycle & flip spin) strictly on wall-clock dt. */
  tickVisuals(dt: number): void {
    const frames = dt * 60
    for (const r of this.racers) {
      r.anim += dt
      r.flipAge += frames
    }
  }

  /** Host: queues a validated guest input for deterministic application at `inp.tick`. */
  enqueueInput(id: string, inp: BufferedInput): void {
    const r = this.racers.find((x) => x.id === id)
    if (!r || r.remote || r.isPlayer || r.left) return
    if (!this.running && inp.action === 'emote') {
      this.applyAction(r, 'emote', inp.emote)
      this.lastAck[id] = Math.max(this.lastAck[id] ?? 0, inp.seq)
      return
    }
    let q = this.guestInputs.get(id)
    if (!q) {
      q = []
      this.guestInputs.set(id, q)
    }
    q.push(inp)
    q.sort((a, b) => a.tick - b.tick || a.seq - b.seq)
  }

  /**
   * Guest (or Host): performs a local player action and, when in guest prediction mode,
   * records it in `pendingInputs` tagged with the upcoming tick for host reconciliation.
   */
  queuePlayerAction(action: InputAction, emoteIdx?: number): BufferedInput | null {
    const ok = this.applyAction(this.player, action, emoteIdx)
    if (!ok) return null
    const seq = this.nextInputSeq++
    const targetTick = this.running ? this.tick + 1 : 0
    const entry: BufferedInput = {
      seq,
      tick: targetTick,
      action,
      ...(action === 'emote' ? { emote: emoteIdx ?? 0 } : {}),
    }
    if (this.predMode && this.running) {
      this.pendingInputs.push(entry)
    }
    return entry
  }

  /** Deterministic action dispatcher shared by local player, host guest simulation, and replay. */
  applyAction(r: Racer, action: InputAction, emoteIdx?: number): boolean {
    switch (action) {
      case 'switch':
        return this.switchRacer(r)
      case 'sprint':
        return this.sprint(r)
      case 'skill':
        return this.cast(r)
      case 'emote':
        return this.emote(r, emoteIdx ?? 0)
    }
  }

  /** Exports complete authoritative state of one racer for host snapshot broadcast & prediction history. */
  exportAuthState(r: Racer): RacerAuthState {
    return {
      id: r.id,
      x: r3(r.body.x),
      y: r3(r.body.y),
      vy: r3(r.body.vy),
      g: r.body.g,
      grounded: r.body.grounded,
      airSwitch: r.body.airSwitch,
      blocked: r.body.blocked,
      blockedTime: r3(r.body.blockedTime),
      zoneX: r.body.zoneX,
      dead: r.body.dead,
      cause: r.body.cause,
      respawnTimer: r3(r.respawnTimer),
      protect: r3(r.protect),
      finished: r.finished,
      finishTime: r.finishTime,
      eliminated: r.eliminated,
      eliminatedAt: r.eliminatedAt,
      bestX: r3(r.bestX),
      lastCheckpoint: r.lastCheckpoint,
      lastDeathCp: r.lastDeathCp,
      cpDeaths: r.cpDeaths,
      switches: r.switches,
      deaths: r.deaths,
      perfects: r.perfects,
      boost: r3(r.boost),
      meter: r3(r.meter),
      sprint: r3(r.sprint),
      overdrive: r.overdrive,
      stumble: r3(r.stumble),
      padX: r.padX,
      orbX: r.orbX,
      skill: r.skill,
      knock: r3(r.knock),
      emote: r.emote,
      emoteN: r.emoteN,
    }
  }

  private applyAuthStateToRacer(r: Racer, s: RacerAuthState, preserveBody = false): void {
    if (!preserveBody) {
      if (s.g !== r.body.g) r.flipAge = 0
      r.body.x = s.x
      r.body.y = s.y
      r.body.vy = s.vy
      r.body.g = s.g
      r.body.grounded = s.grounded
      r.body.airSwitch = s.airSwitch
      r.body.blocked = s.blocked
      r.body.blockedTime = s.blockedTime
      r.body.zoneX = s.zoneX
      r.body.dead = s.dead
      r.body.cause = s.cause
    }
    r.respawnTimer = s.respawnTimer
    r.protect = s.protect
    r.finished = s.finished
    r.finishTime = s.finishTime
    r.eliminated = s.eliminated
    r.eliminatedAt = s.eliminatedAt
    r.bestX = s.bestX
    r.lastCheckpoint = s.lastCheckpoint
    r.lastDeathCp = s.lastDeathCp
    r.cpDeaths = s.cpDeaths
    r.switches = s.switches
    r.deaths = s.deaths
    r.perfects = s.perfects
    r.boost = s.boost
    r.meter = s.meter
    r.sprint = s.sprint
    r.overdrive = s.overdrive
    r.stumble = s.stumble
    r.padX = s.padX
    r.orbX = s.orbX
    r.skill = s.skill
    r.knock = s.knock
    r.emote = s.emote
    r.emoteN = s.emoteN
  }

  hasPendingSnapEvents(): boolean {
    return this.pendingSnapEvents.length > 0
  }

  /** Host: exports full authoritative snapshot at current simulation tick. */
  exportSnapshot(seed: number): SnapshotMsg {
    const events = this.pendingSnapEvents.length > 0 ? this.pendingSnapEvents.splice(0) : undefined
    return {
      type: 'snapshot',
      seed,
      tick: this.tick,
      ack: { ...this.lastAck },
      chaseX: r3(this.chaseX),
      nextKnock: r3(this.nextKnock),
      over: this.over,
      racers: this.racers.map((r) => this.exportAuthState(r)),
      ...(events ? { events } : {}),
    }
  }

  /**
   * Guest: consumes a host SnapshotMsg, buffers remote states for smooth interpolation,
   * discards acknowledged local inputs, and rolls back + deterministically replays
   * unacknowledged inputs whenever local prediction diverged from host authority.
   */
  applySnapshot(snap: SnapshotMsg, arrivalMs = typeof performance !== 'undefined' ? performance.now() : 0): void {
    if (snap.tick < this.lastAppliedSnapTick) return
    if (snap.tick === 0 && this.lastAppliedSnapTick === 0 && this.tick > 0) return
    this.lastAppliedSnapTick = snap.tick
    this.chaseX = snap.chaseX
    this.nextKnock = snap.nextKnock
    this.latestRemoteTick = snap.tick
    this.estHostTickAt = arrivalMs

    // Process authoritative discrete combat/knockout events
    if (snap.events) {
      for (const ev of snap.events) {
        if (ev.type === 'cast') {
          const caster = this.racers.find((r) => r.id === ev.id)
          if (caster && caster.id !== this.player.id) {
            const targets = ev.targets
              .map((tid) => this.racers.find((r) => r.id === tid))
              .filter((r): r is Racer => Boolean(r))
            this.events.push({ type: 'cast', racer: caster, skill: ev.skill, targets })
          }
        } else if (ev.type === 'knockup') {
          const target = this.racers.find((r) => r.id === ev.id)
          if (target) this.events.push({ type: 'knockup', racer: target, by: ev.by, skill: ev.skill })
        } else if (ev.type === 'bump') {
          const bumper = this.racers.find((r) => r.id === ev.id)
          const target = this.racers.find((r) => r.id === ev.target)
          if (bumper && target) this.events.push({ type: 'bump', racer: bumper, target })
        } else if (ev.type === 'knockout') {
          const target = this.racers.find((r) => r.id === ev.id)
          if (target) this.events.push({ type: 'knockout', racer: target })
        }
      }
    }

    for (const rs of snap.racers) {
      const r = this.racers.find((x) => x.id === rs.id)
      if (!r) continue

      if (r.id !== this.player.id) {
        const wasDead = r.body.dead
        const wasFin = r.finished
        const wasElim = r.eliminated
        const prevEmoteN = r.emoteN
        const prevG = r.body.g

        let buf = this.interpBuf.get(r.id)
        if (!buf) {
          buf = []
          this.interpBuf.set(r.id, buf)
        }
        const first = buf.length === 0
        if (buf.length > 0 && buf[buf.length - 1].tick === snap.tick) {
          buf[buf.length - 1] = { tick: snap.tick, at: arrivalMs, s: rs }
        } else {
          buf.push({ tick: snap.tick, at: arrivalMs, s: rs })
          if (buf.length > 24) buf.shift()
        }

        this.applyAuthStateToRacer(r, rs, !first)
        if (rs.g !== prevG) r.flipAge = 0
        if (rs.dead && !wasDead && !rs.finished) this.events.push({ type: 'death', racer: r })
        else if (!rs.dead && wasDead && !rs.eliminated) {
          r.flipAge = 99
          this.events.push({ type: 'respawn', racer: r })
        }
        if (rs.emoteN !== prevEmoteN && rs.emote >= 0) {
          this.events.push({ type: 'emote', racer: r, emote: rs.emote })
        }
        if (rs.finished && !wasFin) {
          if (!this.finishOrder.includes(r)) {
            this.finishOrder.push(r)
            this.finishOrder.sort((a, b) => (a.finishTime ?? 0) - (b.finishTime ?? 0))
          }
          this.events.push({ type: 'finish', racer: r, position: this.finishOrder.indexOf(r) + 1 })
        }
        if (rs.eliminated && !wasElim) {
          if (!this.eliminationOrder.includes(r)) this.eliminationOrder.push(r)
          this.events.push({ type: 'eliminated', racer: r })
        }
        continue
      }

      // Local player reconciliation: drop what the host has processed; the rest is replayed on top of host state
      const ackSeq = snap.ack[this.player.id] ?? 0
      if (ackSeq > 0 && this.pendingInputs.length > 0) {
        this.pendingInputs = this.pendingInputs.filter((inp) => inp.seq > ackSeq)
      }

      if (!this.running && snap.tick === 0) {
        if (rs.emoteN !== r.emoteN && rs.emote >= 0) {
          r.emoteN = rs.emoteN
          r.emote = rs.emote
          this.events.push({ type: 'emote', racer: r, emote: rs.emote })
        }
        continue
      }

      const wasDead = r.body.dead
      const wasFin = r.finished
      const wasElim = r.eliminated

      if (snap.tick > this.tick) {
        // host is ahead of this device (clock catch-up): host state wins outright
        this.applyAuthStateToRacer(r, rs, false)
        this.tick = snap.tick
        this.time = snap.tick * DT
        this.predHistory.clear()
        this.predHistory.set(snap.tick, rs)
        this.pendingInputs = []
      } else {
        const pred = this.predHistory.get(snap.tick)
        if (authDiverged(pred, rs)) {
          const targetTick = this.tick
          const savedAnim = r.anim
          const savedFlipAge = r.flipAge
          this.applyAuthStateToRacer(r, rs, false)
          r.lastSwitchTick = -1
          this.tick = snap.tick
          this.time = snap.tick * DT
          this.replaying = true
          const used = new Set<number>()
          // inputs the host has not processed by snap.tick are applied before the first replayed step,
          // exactly where the host will apply them once they arrive
          for (let t = snap.tick + 1; t <= targetTick; t++) {
            this.tick = t
            this.time = t * DT
            for (const inp of this.pendingInputs) {
              if (!used.has(inp.seq) && inp.tick <= t) {
                used.add(inp.seq)
                this.applyAction(r, inp.action, inp.emote)
              }
            }
            this.stepSingleRacer(r, this.time)
            this.predHistory.set(t, this.exportAuthState(r))
          }
          for (const inp of this.pendingInputs) {
            if (!used.has(inp.seq) && inp.tick <= targetTick) this.applyAction(r, inp.action, inp.emote)
          }
          this.tick = targetTick
          this.time = targetTick * DT
          this.replaying = false
          r.anim = savedAnim
          r.flipAge = savedFlipAge
          this.predHistory.set(targetTick, this.exportAuthState(r))
        }
        for (const k of this.predHistory.keys()) {
          if (k < snap.tick - 10) this.predHistory.delete(k)
        }
      }

      // Reconcile discrete lifecycle notifications if host caught something guest missed
      if (r.body.dead && !wasDead && !r.finished) this.events.push({ type: 'death', racer: r })
      else if (!r.body.dead && wasDead && !r.eliminated) this.events.push({ type: 'respawn', racer: r })
      if (r.finished && !wasFin) {
        if (!this.finishOrder.includes(r)) {
          this.finishOrder.push(r)
          this.finishOrder.sort((a, b) => (a.finishTime ?? 0) - (b.finishTime ?? 0))
        }
        this.events.push({ type: 'finish', racer: r, position: this.finishOrder.indexOf(r) + 1 })
      }
      if (r.eliminated && !wasElim) {
        if (!this.eliminationOrder.includes(r)) this.eliminationOrder.push(r)
        this.events.push({ type: 'eliminated', racer: r })
      }
    }

    if (snap.over && !this.over) {
      this.over = true
      this.running = false
    }
  }

  /**
   * Guest: interpolates remote humans & AI bots smoothly from buffered host snapshots
   * at `estHostTick - INTERP_TICKS` (~50ms behind snapshot head), with bounded linear
   * extrapolation up to 150ms during brief jitter.
   */
  interpolateRemotes(nowMs = typeof performance !== 'undefined' ? performance.now() : 0): void {
    if (!this.predMode || this.estHostTickAt === 0) return
    const elapsedTicks = Math.max(0, (nowMs - this.estHostTickAt) / (DT * 1000))
    const renderTick = Math.max(0, this.latestRemoteTick + elapsedTicks - INTERP_TICKS)

    for (const r of this.racers) {
      if (!r.remote) continue
      const buf = this.interpBuf.get(r.id)
      if (!buf || buf.length === 0) continue

      const first = buf[0]
      const last = buf[buf.length - 1]
      if (renderTick <= first.tick) {
        r.body.x = first.s.x
        r.body.y = first.s.y
        r.body.vy = first.s.vy
        r.body.g = first.s.g
        r.body.grounded = first.s.grounded
        continue
      }

      if (renderTick >= last.tick) {
        const extraTicks = Math.min(MAX_EXTRAP_TICKS, renderTick - last.tick)
        if (!last.s.dead && !last.s.finished && !last.s.eliminated && extraTicks > 0) {
          const sp = speedAt(this.level, last.s.x)
          r.body.x = last.s.x + sp * extraTicks * DT
          r.body.y = last.s.grounded ? last.s.y : last.s.y + last.s.vy * extraTicks * DT
        } else {
          r.body.x = last.s.x
          r.body.y = last.s.y
        }
        r.body.vy = last.s.vy
        r.body.g = last.s.g
        r.body.grounded = last.s.grounded
        continue
      }

      // Interpolate between bracketing snapshots
      for (let i = 0; i < buf.length - 1; i++) {
        const a = buf[i]
        const b = buf[i + 1]
        if (renderTick >= a.tick && renderTick <= b.tick) {
          if (a.s.dead !== b.s.dead || Math.abs(b.s.x - a.s.x) > 120) {
            r.body.x = b.s.x
            r.body.y = b.s.y
            r.body.vy = b.s.vy
            r.body.g = b.s.g
            r.body.grounded = b.s.grounded
          } else {
            const alpha = (renderTick - a.tick) / Math.max(1, b.tick - a.tick)
            r.body.x = a.s.x + (b.s.x - a.s.x) * alpha
            r.body.y = a.s.y + (b.s.y - a.s.y) * alpha
            r.body.vy = a.s.vy + (b.s.vy - a.s.vy) * alpha
            r.body.g = alpha >= 0.5 ? b.s.g : a.s.g
            r.body.grounded = alpha >= 0.5 ? b.s.grounded : a.s.grounded
          }
          break
        }
      }
    }
  }

  /** Legacy compact state ingestion (retained for compatibility). */
  applyRemote(id: string, s: NetState, at: number) {
    const r = this.racers.find((x) => x.id === id)
    if (!r || !r.remote || r.left) return
    this.targets.set(id, { s, at })
    r.bestX = Math.max(r.bestX, s.bestX)
    const cps = this.level.checkpoints
    for (let i = cps.length - 1; i >= 0; i--) {
      if (s.bestX >= cps[i]) {
        if (cps[i] > r.lastCheckpoint) r.lastCheckpoint = cps[i]
        break
      }
    }
    r.switches = s.switches
    if (s.g !== r.body.g) r.flipAge = 0
    if (s.dead && !r.body.dead && !r.finished) {
      r.body.dead = true
      r.deaths = s.deaths
      this.events.push({ type: 'death', racer: r })
    } else if (!s.dead && r.body.dead && !r.eliminated) {
      r.body = makeBody(s.x, s.y, s.g)
      r.protect = 1.2
      r.flipAge = 99
      this.events.push({ type: 'respawn', racer: r })
    }
    r.deaths = s.deaths
    r.sprint = s.sprint ? 1 : 0
    r.overdrive = s.sprint === 2
    r.knock = s.ku ? 0.3 : 0
    if (s.emoteN !== undefined && s.emoteN !== r.emoteN && s.emote !== undefined && s.emote >= 0) {
      r.emoteN = s.emoteN
      r.emote = s.emote
      this.events.push({ type: 'emote', racer: r, emote: s.emote })
    }
    if (s.finished && !r.finished) {
      r.finished = true
      r.finishTime = s.finishTime ?? this.time
      r.body.x = Math.max(r.body.x, s.x)
      this.finishOrder.push(r)
      this.finishOrder.sort((a, b) => (a.finishTime ?? 0) - (b.finishTime ?? 0))
      this.events.push({ type: 'finish', racer: r, position: this.finishOrder.indexOf(r) + 1 })
    }
    if (s.eliminated && !r.eliminated) {
      r.eliminated = true
      r.eliminatedAt = s.eliminatedAt ?? this.time
      r.body.dead = true
      this.eliminationOrder.push(r)
      this.events.push({ type: 'eliminated', racer: r })
    }
  }

  /** A remote runner whose device left the room: out of the race where it stood. */
  dropRemote(id: string) {
    const r = this.racers.find((x) => x.id === id)
    if (!r || r.left) return
    r.left = true
    if (r.finished || r.eliminated) return
    r.eliminated = true
    r.eliminatedAt = this.time
    r.body.dead = true
    this.eliminationOrder.push(r)
    this.emitNetEvent({ type: 'knockout', id: r.id })
  }

  /** Legacy compact state export (retained for compatibility). */
  netState(r: Racer): NetState {
    return {
      x: Math.round(r.body.x * 10) / 10,
      y: Math.round(r.body.y * 10) / 10,
      g: r.body.g,
      grounded: r.body.grounded,
      dead: r.body.dead,
      finished: r.finished,
      finishTime: r.finishTime,
      eliminated: r.eliminated,
      eliminatedAt: r.eliminatedAt,
      bestX: Math.round(r.bestX),
      switches: r.switches,
      deaths: r.deaths,
      sprint: r.sprint > 0 ? (r.overdrive ? 2 : 1) : 0,
      emote: r.emote,
      emoteN: r.emoteN,
      ku: r.knock > 0 ? 1 : 0,
    }
  }

  get arcade(): boolean {
    return this.config.style !== 'gravity'
  }

  get skillsOn(): boolean {
    return this.arcade && this.config.skills !== false && this.config.mode !== 'practice'
  }

  get tutorial(): boolean {
    return this.config.mode === 'tutorial'
  }

  private canBeHit(o: Racer) {
    return !o.eliminated && !o.finished && !o.body.dead && !o.left
  }

  skillTarget(r: Racer): Racer | null {
    let best: Racer | null = null
    for (const o of this.racers) {
      if (o === r || !this.canBeHit(o)) continue
      const dx = o.body.x - r.body.x
      if (dx > 0 && dx <= UPPERCUT_RANGE && (!best || dx < best.body.x - r.body.x)) best = o
    }
    return best
  }

  quakeTargets(r: Racer): Racer[] {
    return this.racers.filter((o) => o !== r && this.canBeHit(o) && Math.abs(o.body.x - r.body.x) <= QUAKE_RANGE)
  }

  cast(r: Racer): boolean {
    if (!this.running || !r.skill || r.finished || r.eliminated || r.body.dead || r.knock > 0) return false
    const skill = r.skill
    let targets: Racer[]
    if (skill === 'uppercut') {
      const t = this.skillTarget(r)
      if (!t) return false
      targets = [t]
    } else targets = this.quakeTargets(r)
    r.skill = null
    this.emit({ type: 'cast', racer: r, skill, targets })
    this.emitNetEvent({ type: 'cast', id: r.id, skill, targets: targets.map((t) => t.id) })
    for (const t of targets) if (!t.remote) this.knockUp(t, r.name, skill)
    return true
  }

  castPlayer(): boolean {
    return this.cast(this.player)
  }

  knockUp(r: Racer, by: string, skill: SkillKind): boolean {
    if (!this.canBeHit(r) || r.remote || r.protect > 0 || r.knock > 0 || (r.sprint > 0 && r.overdrive)) return false
    r.knock = KNOCK_TIME
    r.body.grounded = false
    r.body.airSwitch = false
    r.body.vy = -r.body.g * KNOCK_VY
    r.boost = 0
    r.sprint = 0
    r.overdrive = false
    r.stumble = 0
    r.flipAge = 0
    if (r.brain) {
      r.brain.pendingAt = null
      r.brain.wanted = false
    }
    this.emit({ type: 'knockup', racer: r, by, skill })
    this.emitNetEvent({ type: 'knockup', id: r.id, by, skill })
    return true
  }

  private pickOrb(r: Racer) {
    const ch = this.level.chunks[Math.floor(r.body.x / 640)]
    if (!ch || r.skill) return
    for (const o of ch.orbs) {
      if (o.x === r.orbX) continue
      const hit = r.body.x + RUNNER_W > o.x - ORB_R && r.body.x < o.x + ORB_R && r.body.y + RUNNER_H > o.y - ORB_R && r.body.y < o.y + ORB_R
      if (!hit) continue
      r.orbX = o.x
      const place = this.ranking().indexOf(r)
      const quake = this.tutorial ? 0 : place === 0 ? 0.7 : 0.35
      // Deterministic per-orb choice so guest prediction & host authority agree even across varied runner orders
      const orbRng = createRng(hashSeed(this.level.seed, 'orb', Math.round(o.x), place === 0 ? 1 : 0))
      r.skill = orbRng.next() < quake ? 'quake' : 'uppercut'
      this.emit({ type: 'orb', racer: r, skill: r.skill })
    }
  }

  private aiSkill(r: Racer) {
    const b = r.brain
    if (!b || !r.skill || r.knock > 0) return
    if (r.skill === 'uppercut') {
      if (this.skillTarget(r) && b.rng.chance(1.4 * DT)) this.cast(r)
    } else {
      const n = this.quakeTargets(r).length
      if (n > 0 && b.rng.chance((n > 1 ? 3 : 1.2) * DT)) this.cast(r)
    }
  }

  emote(r: Racer, i: number): boolean {
    const racing = this.running && !r.finished && !r.eliminated
    if (racing || r.remote) return false
    r.emote = i
    r.emoteN++
    this.emit({ type: 'emote', racer: r, emote: i })
    return true
  }

  private followRemote(r: Racer, now: number) {
    if (this.predMode && this.interpBuf.has(r.id)) {
      // Handled by interpolateRemotes()
      return
    }
    const t = this.targets.get(r.id)
    if (!t || r.body.dead) return
    const sp = speedAt(this.level, r.body.x)
    const lag = Math.min(0.25, Math.max(0, (now - t.at) / 1000))
    const tx = t.s.x + (t.s.finished ? 0 : sp * lag)
    r.body.x += sp * DT
    const err = tx - r.body.x
    r.body.x = Math.abs(err) > 120 ? tx : r.body.x + err * 0.2
    r.body.y += (t.s.y - r.body.y) * 0.45
    r.body.g = t.s.g
    r.body.grounded = t.s.grounded
    if (r.body.x > r.bestX) r.bestX = r.body.x
  }

  private makeRacer(id: string, name: string, charId: string, color: string, brain: Brain | null): Racer {
    return {
      id,
      name,
      charId,
      color,
      isPlayer: !brain,
      ai: !!brain,
      remote: false,
      left: false,
      brain,
      body: makeBody(START_X, FLOOR_Y - RUNNER_H, 1),
      finished: false,
      finishTime: null,
      eliminated: false,
      eliminatedAt: null,
      respawnTimer: 0,
      protect: 0,
      deaths: 0,
      switches: 0,
      anim: 0,
      flipAge: 99,
      lastCheckpoint: START_X,
      lastDeathCp: -1,
      bestX: START_X,
      boost: 0,
      perfects: 0,
      meter: 0,
      sprint: 0,
      slip: false,
      overdrive: false,
      stumble: 0,
      emote: -1,
      emoteN: 0,
      padX: -1,
      cpDeaths: 0,
      skill: null,
      orbX: -1,
      knock: 0,
      lastSwitchTick: -1,
    }
  }

  private fill(r: Racer, amount: number) {
    const late = !this.level.endless && this.progressOf(r) > 0.9 ? 2 : 1
    r.meter = Math.min(1, r.meter + amount * late)
  }

  sprint(r: Racer): boolean {
    if (!this.arcade || !this.running || r.finished || r.eliminated || r.body.dead || r.knock > 0 || r.sprint > 0 || r.meter < SPRINT_COST) return false
    const overdrive = r.meter >= 1
    r.meter -= overdrive ? 1 : SPRINT_COST
    r.sprint = overdrive ? OVERDRIVE_TIME : SPRINT_TIME
    r.overdrive = overdrive
    const sling = r.slip
    if (sling) r.boost = Math.max(r.boost, SLING_BOOST)
    this.emit({ type: 'sprint', racer: r, overdrive, sling })
    return true
  }

  private chain(r: Racer) {
    if (!this.arcade || r.sprint <= 0) return
    r.sprint = Math.min(CHAIN_MAX, r.sprint + CHAIN_ADD)
    this.emit({ type: 'chain', racer: r })
  }

  sprintPlayer(): boolean {
    return this.sprint(this.player)
  }

  private eliminate(r: Racer, knockout = false) {
    if (r.eliminated) return
    // Rule-based KO (knockout timer / chase) must not fire before GO.
    if (!this.running && knockout) return
    r.eliminated = true
    r.eliminatedAt = this.time
    r.body.dead = true
    if (!this.eliminationOrder.includes(r)) this.eliminationOrder.push(r)
    if (r.brain) r.brain.state = 'Eliminated'
    this.emit({ type: knockout ? 'knockout' : 'eliminated', racer: r })
    if (knockout) this.emitNetEvent({ type: 'knockout', id: r.id })
    if (r.isPlayer) this.playerDoneAt = this.time
  }

  /** Grant start-line i-frames when the race officially begins. */
  grantStartProtect() {
    for (const r of this.racers) {
      if (r.eliminated || r.finished) continue
      if (r.protect < START_PROTECT) r.protect = START_PROTECT
    }
  }

  private aiSprint(r: Racer) {
    const b = r.brain
    if (!b || r.meter < SPRINT_COST || r.sprint > 0 || !r.body.grounded) return
    const prog = this.level.endless ? 0 : this.progressOf(r)
    const skill = b.base.wrongPerSec === 0 ? 'expert' : b.base.miss <= 0.03 ? 'hard' : b.base.miss <= 0.08 ? 'normal' : 'easy'
    let go = false
    if (skill === 'expert') go = r.meter >= 1 || prog > 0.94
    else if (skill === 'hard') go = (prog > 0.82 && r.meter >= 1) || prog > 0.94 || (r.slip && r.meter >= 1)
    else if (skill === 'normal') go = prog > 0.7 || r.meter >= 1 || (r.slip && b.rng.chance(0.4 * DT))
    else go = b.rng.chance(0.5 * DT)
    if (go) this.sprint(r)
  }

  closeCall(r: Racer): boolean {
    const b = r.body
    if (!b.grounded || b.dead) return false
    const geo = geoAt(this.level, b.x)
    const win = speedAt(this.level, b.x) * this.speedMult(r) * PERFECT_WINDOW
    const front = b.x + RUNNER_W
    const feet = b.g === 1 ? b.y + RUNNER_H : b.y
    for (const s of geo.spikes) {
      if (s.period && !spikeCycle(s, this.time).out) continue
      const d = s.x - front
      if (d >= 0 && d <= win && s.y < b.y + RUNNER_H && s.y + s.h > b.y) return true
    }
    let support: { x: number; y: number; w: number; h: number } | null = null
    const surfaces: { x: number; y: number; w: number; h: number }[] = [...geo.solids]
    for (const m of geo.movers) surfaces.push({ x: m.x, y: moverY(m, this.time), w: m.w, h: m.h })
    for (const s of surfaces) {
      const surf = b.g === 1 ? s.y : s.y + s.h
      if (Math.abs(surf - feet) < 1.5 && s.x < front && s.x + s.w > b.x) {
        if (!support || s.x + s.w > support.x + support.w) support = s
        continue
      }
      const d = s.x - front
      if (d >= 0 && d <= win && s.y < b.y + RUNNER_H - 1 && s.y + s.h > b.y + 1) return true
    }
    if (support) {
      const edge = support.x + support.w
      const d = edge - b.x
      if (d >= 0 && d <= win) {
        const continues = surfaces.some((s) => s !== support && Math.abs((b.g === 1 ? s.y : s.y + s.h) - feet) < 1.5 && s.x <= edge + 2 && s.x + s.w > edge)
        if (!continues) return true
      }
    }
    return false
  }

  get player(): Racer {
    return this.racers[0]
  }

  keepFromX(): number {
    let back = Infinity
    for (const r of this.racers) if (!r.eliminated) back = Math.min(back, r.body.x, r.lastCheckpoint)
    return back
  }

  get limitedLives(): boolean {
    return this.respawns && this.config.mode !== 'practice' && this.config.mode !== 'tutorial'
  }

  livesLeft(r: Racer): number | null {
    if (!this.limitedLives) return null
    if (r.eliminated) return 0
    return Math.max(0, LIVES - r.deaths)
  }

  get respawns(): boolean {
    if (this.config.mode === 'endless') return false
    if (this.config.mode === 'practice' || this.config.mode === 'tutorial') return true
    return this.config.rules !== 'elimination'
  }

  switchRacer(r: Racer): boolean {
    if (!this.running || r.finished || r.eliminated || r.body.dead || r.knock > 0) return false
    if (r.lastSwitchTick === this.tick) return false
    const close = this.closeCall(r)
    const air = !r.body.grounded
    if (doSwitch(r.body)) {
      r.lastSwitchTick = this.tick
      r.switches++
      r.flipAge = 0
      this.emit({ type: 'switch', racer: r, air })
      if (close) {
        r.perfects++
        if (this.arcade) {
          r.boost = PERFECT_BOOST
          this.fill(r, FILL.perfect)
        }
        this.emit({ type: 'perfect', racer: r })
        this.chain(r)
      }
      return true
    }
    return false
  }

  switchPlayer(): boolean {
    return this.switchRacer(this.player)
  }

  private stepSingleRacer(r: Racer, t: number): void {
    if (r.eliminated) return
      if (r.finished) {
        if (this.level.finishX !== null) r.body.x = this.level.finishX
      return
      }
      if (r.body.dead) {
        r.respawnTimer -= DT
        if (r.respawnTimer <= 0) this.respawn(r)
      return
      }
      if (r.knock > 0) r.knock = Math.max(0, r.knock - DT)
      if (r.brain && r.knock <= 0) {
        const due = r.brain.pendingAt !== null && t >= r.brain.pendingAt
        const close = due && this.arcade && this.closeCall(r)
        if (updateBrain(r.brain, r.body, this.level, t, this.speedMult(r), this.thinkBudget)) {
          r.switches++
          r.flipAge = 0
        this.emit({ type: 'switch', racer: r })
          if (close) {
            r.boost = PERFECT_BOOST
            this.fill(r, FILL.perfect)
            this.chain(r)
          }
        }
        if (this.arcade) this.aiSprint(r)
        if (this.skillsOn && !this.tutorial) this.aiSkill(r)
      }
      if (this.skillsOn && !(this.tutorial && r.ai)) this.pickOrb(r)
      if (r.protect > 0) r.protect -= DT
      if (r.boost > 0) r.boost = Math.max(0, r.boost - DT)
      if (r.sprint > 0) {
        r.sprint = Math.max(0, r.sprint - DT)
        if (r.sprint === 0) r.overdrive = false
      }
      if (r.stumble > 0) r.stumble = Math.max(0, r.stumble - DT)

    // slipstream
      r.slip = false
    if (this.arcade) {
      for (const o of this.racers) {
        if (o === r || o.eliminated || o.body.dead || o.body.g !== r.body.g) continue
        const dx = o.body.x - r.body.x
        if (dx > 14 && dx < 72 && Math.abs(o.body.y - r.body.y) < 12) {
          r.slip = true
          break
        }
        }
      }
      if (r.slip) this.fill(r, FILL.slip * DT)

    // shoulder bump (authoritative / local offline only)
    if (!this.predMode && this.arcade && r.sprint > 0) {
        for (const o of this.racers) {
          if (o === r || o.remote || o.eliminated || o.finished || o.body.dead || o.body.g !== r.body.g) continue
          if (o.sprint > 0 || o.stumble > 0 || o.protect > 0) continue
          if (Math.abs(o.body.x - r.body.x) < RUNNER_W && Math.abs(o.body.y - r.body.y) < 12) {
            o.stumble = STUMBLE_TIME
            o.boost = 0
          this.emit({ type: 'bump', racer: r, target: o })
          this.emitNetEvent({ type: 'bump', id: r.id, target: o.id })
          }
        }
      }

    // boost pads
      const ch = this.level.chunks[Math.floor(r.body.x / 640)]
      if (this.arcade && ch && r.body.grounded) {
        const feet = r.body.g === 1 ? r.body.y + RUNNER_H : r.body.y
        for (const pad of ch.pads) {
          if (pad.x !== r.padX && pad.g === r.body.g && Math.abs(feet - pad.y) < 1.5 && r.body.x + RUNNER_W > pad.x && r.body.x < pad.x + pad.w) {
            r.padX = pad.x
            r.boost = Math.max(r.boost, PAD_BOOST)
            this.fill(r, FILL.pad)
          this.emit({ type: 'pad', racer: r })
          }
        }
      }

      const invincible = this.config.mode === 'practice' && this.config.invincible
      const isProtected = r.protect > 0 || invincible
      const wasDead = r.body.dead
      const speed = speedAt(this.level, r.body.x) * this.speedMult(r)
      stepBody(r.body, geoAt(this.level, r.body.x), t, speed, isProtected)
      if (r.body.zoned) {
        r.flipAge = 0
      this.emit({ type: 'switch', racer: r })
      }
    if (r.body.landed && r.isPlayer) this.emit({ type: 'land', racer: r })
      if (!isProtected && !r.body.dead && r.body.blockedTime > TRAP_TIME) {
        r.body.dead = true
        r.body.cause = 'trapped'
      }
      if (r.body.dead && !wasDead) this.onDeath(r)
      if (r.body.x > r.bestX) r.bestX = r.body.x

      // checkpoints
      const cps = this.level.checkpoints
      for (let i = cps.length - 1; i >= 0; i--) {
        if (r.body.x >= cps[i]) {
          if (cps[i] > r.lastCheckpoint) {
            r.lastCheckpoint = cps[i]
            if (r.brain && r.brain.stuck) {
              r.brain.stuck = 0
              r.brain.profile = r.brain.base
            }
            if (i > 0 && r.deaths === r.cpDeaths) this.fill(r, FILL.clean)
            r.cpDeaths = r.deaths
          if (r.isPlayer && this.config.checkpoints && i > 0) this.emit({ type: 'checkpoint', racer: r })
          }
          break
        }
      }

      // finish — once; pin at the line; race.over stays false until checkOver
      if (this.level.finishX !== null && r.body.x >= this.level.finishX && !r.finished) {
        r.finished = true
        r.finishTime = t
        r.body.x = this.level.finishX
        r.boost = 0
        r.sprint = 0
        r.overdrive = false
        if (!this.finishOrder.includes(r)) this.finishOrder.push(r)
        if (r.brain) r.brain.state = 'Finished'
        const pos = this.finishOrder.indexOf(r) + 1
        this.emit({ type: 'finish', racer: r, position: pos })
        if (r.isPlayer) this.playerDoneAt = t
        this.debugFinishLog?.(
          `FINISH id=${r.id} name=${r.name} pos=${pos} tick=${this.tick} t=${t.toFixed(3)} ` +
            `active=${this.racers.filter((x) => !x.finished && !x.eliminated).length} over=${this.over} running=${this.running}`,
        )
      }
    }

  step(): void {
    if (!this.running || this.over) return
    this.tick++
    this.time += DT
    const t = this.time
    const now = typeof performance !== 'undefined' ? performance.now() : 0
    this.thinkBudget.left = AI_STEP_BUDGET
    if (this.tutorial) this.lessonSetup()

    // Host: apply queued guest inputs scheduled at or before this simulation tick
    if (!this.predMode && this.guestInputs.size > 0) {
      for (const [id, q] of this.guestInputs) {
        if (q.length === 0) continue
        const r = this.racers.find((x) => x.id === id)
        if (!r || r.remote || r.left) {
          q.length = 0
          continue
        }
        while (q.length > 0 && q[0].tick <= this.tick) {
          const inp = q.shift()!
          this.applyAction(r, inp.action, inp.emote)
          this.lastAck[id] = Math.max(this.lastAck[id] ?? 0, inp.seq)
        }
      }
    }

    for (const r of this.racers) {
      if (!this.decoupledVisuals) {
        r.anim += DT
        r.flipAge++
      }
      // Finished/eliminated: skip entirely (finish pin happens at the line).
      if (r.eliminated || r.finished) continue
      if (r.remote) {
        if (r.protect > 0) r.protect -= DT
        if (r.knock > 0) r.knock = Math.max(0, r.knock - DT)
        this.followRemote(r, now)
        continue
      }
      this.stepSingleRacer(r, t)
    }

    // Record local prediction history at this tick for guest reconciliation
    if (this.predMode) {
      this.predHistory.set(this.tick, this.exportAuthState(this.player))
      if (this.predHistory.size > 240) {
        const oldest = this.tick - 200
        for (const k of this.predHistory.keys()) if (k < oldest) this.predHistory.delete(k)
      }
    }

    // Authoritative knockout / chase rules run on host/offline only (guests receive chaseX/nextKnock/events via snapshots)
    if (!this.predMode) {
    if (this.config.rules === 'knockout' && !this.level.endless && t >= this.nextKnock) {
      this.nextKnock += KNOCK_EVERY
      const active = this.ranking().filter((r) => !r.finished && !r.eliminated)
      if (active.length > 1) this.eliminate(active[active.length - 1], true)
    }
    if (this.config.rules === 'chase' && t > 2) {
      const stop = this.level.finishX ?? Infinity
      this.chaseX = Math.min(stop, this.chaseX + speedAt(this.level, Math.max(START_X, this.chaseX)) * 0.96 * DT)
      for (const r of this.racers) {
        if (r.finished || r.eliminated || r.remote) continue
        const at = r.body.dead ? r.lastCheckpoint : r.body.x
        if (at + RUNNER_W < this.chaseX) this.eliminate(r, true)
      }
    }
    this.checkOver()
    }
  }

  speedMult(r: Racer): number {
    if (!this.arcade) return 1
    const sprintMult = r.sprint > 0 ? (r.overdrive ? OVERDRIVE_SPEED : SPRINT_SPEED) : 1
    return (
      Math.min(r.overdrive ? 1.6 : 1.4, (r.boost > 0 ? BOOST_SPEED : 1) * sprintMult * (r.slip ? SLIP_SPEED : 1)) *
      (r.stumble > 0 ? STUMBLE_SPEED : 1) *
      (r.knock > 0 ? KNOCK_SPEED : 1) *
      (this.tutorial && r.ai ? this.pace(r) : 1)
    )
  }

  private lessonSetup() {
    const p = this.player
    if (p.body.dead) return
    const k = lessonAt(this.level, p.body.x)
    if (k <= this.lesson) return
    this.lesson = k
    const l = LESSONS[k]
    if (l.meter) p.meter = Math.max(p.meter, l.meter)
  }

  private pace(r: Racer): number {
    const l = LESSONS[this.lesson]
    if (!l || this.lesson === LESSONS.length - 1) return 1
    const p = this.player
    if (p.body.dead) return 0.9
    const want = l.goal === 'slip' ? 42 : 150
    const dx = r.body.x - p.body.x
    return Math.max(0.78, Math.min(1.3, 1 + (want - dx) / 260))
  }

  private onDeath(r: Racer) {
    // No life loss / KO during countdown, loading, or any non-running phase.
    if (!this.running || this.over) return
    if (r.eliminated || r.finished) return
    r.deaths++
    r.boost = 0
    r.sprint = 0
    r.overdrive = false
    r.stumble = 0
    r.knock = 0
    this.emit({ type: 'death', racer: r })
    if (!this.respawns) {
      this.eliminate(r, true)
      return
    }
    // Three lives: KO on the third death (lives 3→2→1→0). Never KO while lives remain.
    if (this.limitedLives && LIVES - r.deaths <= 0) {
      this.eliminate(r, true)
      return
    }
    const instant = this.config.mode === 'practice' && this.config.invincible
    r.respawnTimer = instant ? RESPAWN_DELAY_INSTANT : RESPAWN_DELAY
    if (r.brain) r.brain.state = 'Respawning'
  }

  private respawn(r: Racer) {
    if (r.eliminated || r.finished) return
    const x = this.config.checkpoints ? r.lastCheckpoint : START_X
    r.body = makeBody(x, FLOOR_Y - RUNNER_H, 1)
    r.protect = RESPAWN_PROTECT
    r.flipAge = 99
    r.respawnTimer = 0
    if (r.brain) {
      r.brain.stuck = r.lastDeathCp === r.lastCheckpoint ? r.brain.stuck + 1 : 0
      r.lastDeathCp = r.lastCheckpoint
      if (r.brain.stuck >= 2) r.brain.profile = { ...AI_PROFILES.expert, miss: r.brain.base.miss, wrongPerSec: 0 }
      r.brain.state = 'Running'
      r.brain.pendingAt = null
      r.brain.thinkTimer = 0
    }
    this.emit({ type: 'respawn', racer: r })
  }

  private checkOver() {
    const active = this.racers.filter((r) => !r.finished && !r.eliminated)
    if (this.level.endless) {
      const alive = this.racers.filter((r) => !r.eliminated)
      if (alive.length === 0) this.end()
      else if (this.config.online && alive.length <= 1) this.end()
      else if (this.player.eliminated && alive.length <= 1) this.end()
      return
    }
    if (active.length === 0) {
      this.debugFinishLog?.(`COMPLETE all_done tick=${this.tick} t=${this.time.toFixed(3)} finishers=${this.finishOrder.length}`)
      this.end()
      return
    }

    const activeHumans = this.racers.some((r) => !r.ai && !r.finished && !r.eliminated)

    // One racer finishing never ends the match. Anchor only after local/human done.
    let doneAnchor: number | null = null
    if (this.config.online) {
      if (activeHumans) {
        this.resetPostDoneStall()
        return
      }
      for (const r of this.racers) {
        if (r.ai) continue
        const t = r.finished ? (r.finishTime ?? this.time) : (r.eliminatedAt ?? this.time)
        if (doneAnchor === null || t > doneAnchor) doneAnchor = t
      }
    } else {
      doneAnchor = this.playerDoneAt
    }

    if (doneAnchor === null) {
      this.resetPostDoneStall()
      return
    }

    if (this.time - doneAnchor > Race.POST_DONE_MAX_WAIT) {
      this.debugFinishLog?.(
        `COMPLETE max_wait tick=${this.tick} t=${this.time.toFixed(3)} active=${active.length}`,
      )
      this.dnfRemaining(active)
      this.end()
      return
    }

    let leadBest = 0
    for (const r of active) if (r.bestX > leadBest) leadBest = r.bestX
    if (this.postDoneLeadBestX === null || leadBest > this.postDoneLeadBestX + 8) {
      this.postDoneLeadBestX = leadBest
      this.postDoneStallSince = this.time
      return
    }
    if (this.postDoneStallSince !== null && this.time - this.postDoneStallSince > Race.POST_DONE_STALL_LIMIT) {
      this.debugFinishLog?.(
        `COMPLETE stall tick=${this.tick} t=${this.time.toFixed(3)} active=${active.length} leadBest=${leadBest.toFixed(1)}`,
      )
      this.dnfRemaining(active)
      this.end()
    }
  }

  private resetPostDoneStall() {
    this.postDoneLeadBestX = null
    this.postDoneStallSince = null
  }

  /** Mark unfinished active racers eliminated so Final Standings always close. */
  private dnfRemaining(active: Racer[]) {
    for (const r of active) {
      if (r.finished || r.eliminated) continue
      this.eliminate(r, false)
    }
  }

  end() {
    if (this.over) return
    this.over = true
    this.running = false
    this.debugFinishLog?.(
      `END tick=${this.tick} t=${this.time.toFixed(3)} finishOrder=${this.finishOrder.map((r) => r.id).join(',')}`,
    )
  }

  ranking(): Racer[] {
    const score = (r: Racer) => {
      if (r.finished) return 1e9 - (r.finishTime ?? 0) * 1000
      if (r.eliminated) return (r.eliminatedAt ?? 0) * 0.001 + r.bestX * 0.000001 - 1e6
      return r.body.dead ? r.lastCheckpoint : r.body.x
    }
    return [...this.racers].sort((a, b) => score(b) - score(a))
  }

  standings(pointsTable?: number[]): Standing[] {
    return this.ranking().map((r, i) => ({
      id: r.id,
      name: r.name,
      charId: r.charId,
      isPlayer: r.isPlayer,
      isAI: r.ai,
      position: i + 1,
      finished: r.finished,
      finishTime: r.finishTime,
      eliminated: r.eliminated,
      distance: Math.max(0, Math.round((r.bestX - START_X) / 32)),
      switches: r.switches,
      deaths: r.deaths,
      points: pointsTable ? (pointsTable[i] ?? 0) : 0,
      perfects: r.perfects,
    }))
  }

  progressOf(r: Racer): number {
    const finish = this.level.finishX ?? this.plannedFinishX
    if (finish === null) return 0
    const x = r.body.dead ? r.lastCheckpoint : r.body.x
    return Math.max(0, Math.min(1, (x - START_X) / (finish - START_X)))
  }
}

export { CEIL_Y, CHUNK_W }
