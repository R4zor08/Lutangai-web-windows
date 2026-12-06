import React, { useEffect, useRef } from 'react'

import { createBrain } from './ai'
import { music, sfx } from './audio'
import { CHUNK_W, DT, RUNNER_H, RUNNER_W, START_X, VIEW_H, VIEW_W } from './constants'
import { EMOTES, emoteText, getCharacter, getMap, TOURNAMENT_POINTS } from './data'
import { createLevel, generateFor, generateNext, LESSONS, recycleChunks, speedAt, totalChunks, type LessonGoal } from './level'
import { actionFor, buzz, prefersReducedMotion } from './settings'
import { LENGTH_SCALE, LIVES, QUAKE_RANGE, Race, SPRINT_COST, type RaceConfig, type SkillKind, type Standing } from './race'
import { netNow, readRemote, sendInput, sendSnapshot, setHostTick, takeGuestInputs, takeSnapshots } from '../net/room'
import { LINEUP_TIME, racePhase } from '../net/protocol'
import { GHOST_STEP, type Ghost, type GhostSample } from './profile'
import { isUpright } from '../ui/format'
import {
  drawChaseWall,
  drawDizzy,
  drawLevel,
  drawOrb,
  drawQuake,
  drawUppercut,
  drawParticles,
  drawRunner,
  drawSpeedLines,
  spawnBurst,
  spawnDust,
  spawnPerfect,
  spawnSwitchBurst,
  spawnTrail,
  updateParticles,
  type Particle,
  type Pose,
} from './render'
import { getImage, preloadCharacters } from './sprites'

export type Quality = 'low' | 'medium' | 'high'

export type HudRacer = {
  id: string
  name: string
  charId: string
  color: string
  /** the emote showing over this runner, with the wall-clock second it was sent */
  emote: { text: string; at: number } | null
  isPlayer: boolean
  /** another person, on another device */
  isHuman: boolean
  progress: number
  dead: boolean
  finished: boolean
  finishTime: number | null
  eliminated: boolean
}

/** The start-line lineup before the lights. */
export { LINEUP_TIME }

export type Hud = {
  phase: 'lineup' | 'countdown' | 'racing' | 'over'
  /** wall-clock seconds since the race view mounted, for emote timing */
  wall: number
  /** a full meter: the next sprint is an Overdrive */
  overdriveReady: boolean
  overdrive: boolean
  /** the latest sprint moment worth calling out */
  flash: { kind: 'overdrive' | 'sling' | 'chain' | 'bump' | 'bumped' | 'orb' | 'hit' | 'whiff' | 'knocked' | 'lesson' | 'gfx'; at: number; name?: string; skill?: SkillKind; n?: number } | null
  /** tutorial: the lesson you are on and whether its goal is done */
  lesson: { index: number; total: number; title: string; text: string; goal: string | null; done: boolean } | null
  /** tutorial: which buttons have been taught so far; everywhere else both are true */
  unlocked: { sprint: boolean; skill: boolean }
  /** a peak section starts within the next second or so */
  danger: boolean
  /** just back from a wipeout: hazards cannot hurt you yet */
  shielded: boolean
  /** the knock-up skill you hold, if any */
  skill: SkillKind | null
  /** Uppercut has someone in reach right now */
  skillTarget: string | null
  /** you are airborne from a knock-up and cannot flip */
  knockedUp: boolean
  /** knock-up orbs are on the track in this race */
  skills: boolean
  /** slow motion at the line: a photo finish is happening */
  photo: boolean
  /** you can emote right now: on the start line or after your race is done */
  canEmote: boolean
  lights: number
  time: number
  position: number
  racers: number
  progress: number
  distance: number
  speed: number
  dead: boolean
  respawnIn: number
  finishedPos: number | null
  eliminated: boolean
  airSwitch: boolean
  grounded: boolean
  hint: { title: string; text: string } | null
  checkpointAt: number
  endless: boolean
  field: HudRacer[]
  /** race time of the last perfect flip */
  perfectAt: number
  perfects: number
  boost: boolean
  /** metres ahead (+) or behind (−) your ghost, when racing one */
  ghostGap: number | null
  /** sprint meter 0..1, and whether a sprint is ready or running */
  meter: number
  sprintReady: boolean
  sprinting: boolean
  slip: boolean
  /** the last tenth: meter fills twice as fast */
  sprintFinish: boolean
  rules: RaceConfig['rules']
  /** knockout: seconds to the next cut */
  knockIn: number | null
  /** the latest runner knocked out or caught, and when */
  knocked: { name: string; at: number; you: boolean } | null
  /** chase: metres between you and the wall */
  chaseGap: number | null
  /** lives you have left this race, or null where wipeouts are free */
  lives: number | null
  /** lives every runner starts with */
  maxLives: number
}

/** Read every animation frame, for the parts of the HUD that run with the game: clock, speed, progress. */
export type LiveTick = {
  /** race clock, seconds */
  time: number
  /** how fast your runner is actually moving right now, km/h */
  kmh: number
  /** 0..1 along the track */
  progress: number
  /** metres covered, for Endless */
  distance: number
  /** every runner, in race order right now */
  field: LiveRunner[]
}

export type LiveRunner = {
  id: string
  progress: number
  /** metres ahead (+) or behind (−) you */
  gap: number
  finished: boolean
  eliminated: boolean
  dead: boolean
}

export type RaceSummary = {
  standings: Standing[]
  mapId: string
  mode: RaceConfig['mode']
  time: number
  seed: number
  length: RaceConfig['length']
  track: RaceConfig['track']
  rules: RaceConfig['rules']
  perfects: number
  /** the player's run, for a ghost; only on a solo device */
  samples?: GhostSample[]
  /** tutorial: lessons with a goal, and how many you completed */
  lessons?: { done: number; total: number; missed: string[] }
}

type Props = {
  config: RaceConfig
  seed: number
  /** Every racer is AI-driven, no input, no countdown, no sound. */
  demo?: boolean
  paused?: boolean
  /** pause/modal UI is open: blocks gameplay input even if online simulation continues */
  menuOpen?: boolean
  quality?: Quality
  fit?: 'contain' | 'cover'
  /** your best run on this exact track, drawn as a see-through runner */
  ghost?: Ghost | null
  /** filled with a function that fires your sprint, for an on-screen button */
  sprintRef?: React.MutableRefObject<(() => void) | null>
  /** filled with a function that fires your knock-up skill */
  skillRef?: React.MutableRefObject<(() => void) | null>
  /** filled with a function that sends an emote (index into EMOTES) */
  emoteRef?: React.MutableRefObject<((i: number) => void) | null>
  /** once you are out: the runner the camera follows; null follows the leader */
  watchId?: string | null
  /** filled with a function that ends the race now (offline), straight to results */
  endRef?: React.MutableRefObject<(() => void) | null>
  onHud?: (h: Hud) => void
  /** called every frame with the fast-moving numbers, so the HUD keeps pace with the game */
  onTick?: (t: LiveTick) => void
  onOver?: (s: RaceSummary) => void
  /** the device could not keep up, so graphics stepped down a level */
  onQualityDrop?: (q: Quality) => void
  className?: string
}

/**
 * The game itself: owns the canvas, the fixed-step loop, chunk streaming,
 * input and effects. Screens wrap it with their own HUD.
 */
export function RaceView({ config, seed, demo = false, paused = false, menuOpen = paused, quality = 'high', fit = 'contain', ghost = null, sprintRef, skillRef, emoteRef, watchId = null, endRef, onHud, onTick, onOver, onQualityDrop, className }: Props) {
  const watchRef = useRef<string | null>(watchId)
  watchRef.current = watchId
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const pausedRef = useRef(paused)
  const menuOpenRef = useRef(menuOpen)
  const qualityRef = useRef(quality)
  const hudRef = useRef(onHud)
  const overRef = useRef(onOver)
  const dropRef = useRef(onQualityDrop)
  dropRef.current = onQualityDrop
  const switchRef = useRef<() => void>(() => {})
  const sprintFire = useRef<() => void>(() => {})
  const skillFire = useRef<() => void>(() => {})
  const emoteFire = useRef<(i: number) => void>(() => {})
  if (sprintRef) sprintRef.current = () => sprintFire.current()
  if (skillRef) skillRef.current = () => skillFire.current()
  if (emoteRef) emoteRef.current = (i) => emoteFire.current(i)
  const endFire = useRef<() => void>(() => {})
  if (endRef) endRef.current = () => endFire.current()
  pausedRef.current = paused
  menuOpenRef.current = menuOpen
  qualityRef.current = quality
  hudRef.current = onHud
  const tickRef = useRef(onTick)
  tickRef.current = onTick
  overRef.current = onOver
  const configKey = JSON.stringify(config)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const g = canvas.getContext('2d')
    if (!g) return
    let cancelled = false
    let raf = 0

    const mapId = config.mode === 'endless' ? 'endless-run' : config.mode === 'tutorial' ? 'first-run' : config.mapId
    const level = createLevel({
      map: getMap(mapId),
      seed,
      speedScale: config.mode === 'practice' ? config.practiceSpeed : 1,
      tutorial: config.mode === 'tutorial',
      track: config.track ?? 'normal',
    })
    const total = totalChunks(level, LENGTH_SCALE[config.length])
    // Prebuild the full finite track so finish-line crossing never stalls on
    // synchronous chunk generation mid-race.
    let built = false
    if (!level.endless) {
      while (generateNext(level, total)) {}
      built = true
    } else {
      for (let i = 0; i < 3; i++) generateNext(level, total)
    }
    const race = new Race(level, config)
    race.decoupledVisuals = true
    // the finish line's spot is known now, so progress runs from the first step
    if (!level.endless) race.plannedFinishX = level.finishX ?? total * CHUNK_W + 224
    preloadCharacters(race.racers.map((r) => r.charId))
    if (level.map.theme.bg) getImage(level.map.theme.bg)
    if (demo) {
      race.racers[0].brain = createBrain('hard', seed ^ 0x5f3759df)
      race.running = true
      race.grantStartProtect()
    }

    const parts: Particle[] = []
    let camX = START_X - 170
    /** who the camera follows, and how long is left of a pan to a new one */
    let followId: string | null = null
    let panT = 0
    let acc = 0
    let last = performance.now()
    let wall = 0
    let phaseT = 0
    let lights = demo ? 4 : 0
    let started = demo
    let overAt: number | null = null
    let reported = false
    let hudT = 0
    // your actual speed, smoothed over a few frames, for the live speedometer
    let liveSpeed = 0
    let lastX: number | null = null
    let dustT = 0
    let shake = 0
    let checkpointAt = -10
    const online = config.online ?? null
    let perfectAt = -10
    let knocked: Hud['knocked'] = null
    const trailT = new Map<string, number>()
    // ghost: record this run, and replay the best one if it was on this very track
    const recording = !demo && !online
    const samples: GhostSample[] = []
    const rival = recording && ghost && ghost.seed === seed && ghost.mapId === mapId && ghost.length === config.length && (ghost.track ?? 'normal') === (config.track ?? 'normal') ? ghost : null
    const ghostAt = (t: number) => {
      if (!rival) return null
      const s = rival.samples
      const f = t / GHOST_STEP
      const i = Math.floor(f)
      if (i >= s.length - 1) return s.length ? { x: s[s.length - 1][0], y: s[s.length - 1][1], g: s[s.length - 1][2], done: true } : null
      const a = s[i]
      const b = s[i + 1]
      const k = f - i
      return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, g: b[2], done: false }
    }
    let netT = 0
    let lastImpSig = ''
    // the lineup: everyone in their ready pose before the lights (not in the tutorial)
    const lineupTime = demo || config.mode === 'tutorial' || race.racers.length < 2 ? 0 : LINEUP_TIME
    const emotes = new Map<string, { i: number; at: number }>()
    const botEmotes = race.racers.filter((r) => r.ai && !r.remote).map((r, k) => ({ r, at: 0.5 + k * 0.35 + Math.random() * 0.6, i: Math.floor(Math.random() * 4) }))
    let flash: Hud['flash'] = null
    let lead = 170
    let photo: { until: number; done: boolean } = { until: 0, done: false }
    let flashWhite = 0
    const ghosts = new Map<string, { x: number; y: number; g: 1 | -1 }[]>()
    /** knock-up visuals in flight, in wall-clock seconds */
    const skillFx: { skill: SkillKind; x: number; y: number; g: 1 | -1; tx: number; ty: number; color: string; at: number }[] = []
    if (!demo) music.reset()
    // a split-second freeze when a knock-up lands, so the hit reads (offline only)
    let hitstop = 0
    const still = prefersReducedMotion()
    // tutorial goals, checked off as you do them in their own lesson
    const tutorial = config.mode === 'tutorial'
    const goalsDone = new Set<LessonGoal>()
    let ceilT = 0
    let slipT = 0
    const complete = (goal: LessonGoal) => {
      if (!tutorial || goalsDone.has(goal) || LESSONS[race.lesson]?.goal !== goal) return
      goalsDone.add(goal)
      flash = { kind: 'lesson', at: race.time }
      sfx.lesson()
      buzz(25)
    }
    // peak sections are announced once, a beat before you reach them
    const warned = new Set<number>()
    let danger = false
    // frame pacing: step graphics down when the device cannot keep up
    let fpsT = 0
    let fpsN = 0
    let lowFpsStreak = 0
    let lastDrop = 0

    const importantSig = () => {
      let s = race.over ? '1' : '0'
      for (const r of race.racers) {
        s += `|${r.finished ? 1 : 0}${r.eliminated ? 1 : 0}${r.body.dead ? 1 : 0}${r.emoteN}`
      }
      return s
    }

    /** Pulls queued guest inputs (host) or authoritative host snapshots (guest). */
    const pullNet = () => {
      if (!online) return
      for (const id of readRemote().departed) race.dropRemote(id)
      if (online.isHost) {
        for (const inp of takeGuestInputs()) {
          race.enqueueInput(inp.id, inp)
        }
        return
      }
      const snaps = takeSnapshots()
      if (snaps.length === 0) return
      if (!started && snaps.some((s) => s.msg.tick > 0)) {
        lights = 4
        sfx.go()
        started = true
        race.running = true
        race.grantStartProtect()
        fpsT = 0
        fpsN = 0
        lowFpsStreak = 0
      }
      let maxX = leadX()
      for (const { msg } of snaps) {
        for (const rs of msg.racers) if (rs.x > maxX) maxX = rs.x
      }
      while (level.chunks.length * CHUNK_W < maxX + CHUNK_W * 2) {
        if (!generateNext(level, total)) break
      }
      for (const { msg, at } of snaps) {
        race.applySnapshot(msg, at)
      }
      handleEvents()
    }

    /** Broadcasts authoritative simulation snapshots from the host at 25 Hz (or immediately on key events). */
    const pushNet = (dt: number) => {
      if (!online || !online.isHost) return
      setHostTick(race.tick)
      netT += dt
      const sig = importantSig()
      const urgent = sig !== lastImpSig || race.hasPendingSnapEvents()
      const interval = started ? 0.04 : 0.1
      if (!urgent && netT < interval) return
      netT = 0
      lastImpSig = sig
      sendSnapshot(race.exportSnapshot(seed))
    }

    const leadX = () => {
      let lead = 0
      for (const r of race.racers) {
        if (r.eliminated || r.finished) continue
        if (r.body.x > lead) lead = r.body.x
      }
      if (lead <= 0) {
        for (const r of race.racers) if (!r.eliminated && r.body.x > lead) lead = r.body.x
      }
      return lead
    }
    // endless: free the track nobody can come back to (behind every runner, respawn point and the camera)
    const recycle = () => {
      if (!level.endless) return
      recycleChunks(level, Math.min(camX, race.keepFromX()))
      for (const ci of warned) if (ci < level.recycledTo) warned.delete(ci)
    }

    /** Must-have track: builds in one go if the leader is about to run off the end. Rare once `buildAhead` runs. */
    const ensureAhead = (margin: number, budget: number) => {
      const lead = leadX()
      let made = 0
      while (level.chunks.length * CHUNK_W < lead + CHUNK_W * margin && made < budget) {
        if (!generateNext(level, total)) break
        made++
      }
      if (made) recycle()
    }

    /**
     * Builds track in the background, a few milliseconds a frame. Finite maps are
     * already fully built at start; endless keeps six sections ahead.
     */
    const buildAhead = (ms: number) => {
      if (built) return
      const want = level.endless ? leadX() + CHUNK_W * 6 : Infinity
      if (level.chunks.length * CHUNK_W >= want) return
      const before = level.chunks.length
      if (!generateFor(level, total, ms) && !level.endless) built = true
      if (level.chunks.length > before) recycle()
    }

    switchRef.current = () => {
      if (demo || pausedRef.current || menuOpenRef.current || !started) return
      if (online && !online.isHost) {
        const inp = race.queuePlayerAction('switch')
        if (inp) sendInput(seed, inp.seq, inp.tick, inp.action)
      } else {
        race.switchPlayer()
      }
    }
    sprintFire.current = () => {
      if (demo || pausedRef.current || menuOpenRef.current || !started) return
      if (online && !online.isHost) {
        const inp = race.queuePlayerAction('sprint')
        if (inp) sendInput(seed, inp.seq, inp.tick, inp.action)
      } else {
        race.sprintPlayer()
      }
    }
    skillFire.current = () => {
      if (demo || pausedRef.current || menuOpenRef.current || !started) return
      const p = race.player
      if (p.skill === 'uppercut' && !race.skillTarget(p) && p.knock <= 0) {
        flash = { kind: 'whiff', at: race.time }
        return
      }
      if (online && !online.isHost) {
        const inp = race.queuePlayerAction('skill')
        if (inp) sendInput(seed, inp.seq, inp.tick, inp.action)
      } else {
        race.castPlayer()
      }
    }
    // out and done watching: wrap the race up now (offline only; online the room decides)
    endFire.current = () => {
      if (!demo && !online && !race.over) race.end()
    }
    emoteFire.current = (i) => {
      if (demo || menuOpenRef.current || i < 0 || i >= EMOTES.length) return
      const last = emotes.get(race.player.id)
      if (last && wall - last.at < 0.8) return
      if (online && !online.isHost) {
        const inp = race.queuePlayerAction('emote', i)
        if (inp) sendInput(seed, inp.seq, inp.tick, inp.action, inp.emote)
      } else {
        race.emote(race.player, i)
      }
    }

    const handleEvents = () => {
      for (const e of race.events) {
        const b = e.racer.body
        const feetY = b.g === 1 ? b.y + RUNNER_H : b.y
        if (e.type === 'switch') {
          if (!demo && e.racer.isPlayer) {
            sfx.switch()
            complete('flip')
            if (e.air) complete('airflip')
          }
          if (qualityRef.current !== 'low') {
            const ch = getCharacter(e.racer.charId)
            // the surface it just left is on the old gravity side
            const leftY = b.g === 1 ? b.y : b.y + RUNNER_H
            spawnSwitchBurst(parts, ch.fx, ch.fxColors, b.x + RUNNER_W / 2, leftY, b.g, e.racer.isPlayer ? 10 : 4)
          }
        } else if (e.type === 'sprint') {
          if (!demo && e.racer.isPlayer) {
            complete('sprint')
            if (e.overdrive) sfx.overdrive()
            else sfx.sprint()
            if (e.sling) sfx.sling()
            flash = e.overdrive ? { kind: 'overdrive', at: race.time } : e.sling ? { kind: 'sling', at: race.time } : flash
            shake = Math.max(shake, e.overdrive ? 0.14 : 0.06)
          }
          if (qualityRef.current !== 'low') {
            const ch = getCharacter(e.racer.charId)
            const n = (e.racer.isPlayer ? 12 : 5) * (e.overdrive ? 2 : 1)
            spawnSwitchBurst(parts, ch.fx, ch.fxColors, b.x, b.y + RUNNER_H / 2, b.g, n)
            if (e.overdrive) spawnPerfect(parts, b.x + RUNNER_W / 2, b.y + RUNNER_H / 2, ch.color)
          }
        } else if (e.type === 'chain') {
          if (!demo && e.racer.isPlayer) {
            sfx.chain()
            flash = { kind: 'chain', at: race.time }
          }
        } else if (e.type === 'bump') {
          const you = e.racer.isPlayer
          const hit = e.target.isPlayer
          if (!demo && (you || hit)) {
            sfx.bump()
            flash = you ? { kind: 'bump', at: race.time, name: e.target.name } : { kind: 'bumped', at: race.time, name: e.racer.name }
            if (hit) shake = Math.max(shake, 0.12)
          }
          const tb = e.target.body
          if (qualityRef.current !== 'low') spawnDust(parts, tb.x + RUNNER_W / 2, tb.g === 1 ? tb.y + RUNNER_H : tb.y, tb.g, 6, '#FFFFFF')
        } else if (e.type === 'orb') {
          if (!demo && e.racer.isPlayer) {
            sfx.orb()
            flash = { kind: 'orb', at: race.time, skill: e.skill }
          }
          if (qualityRef.current !== 'low' && (e.racer.isPlayer || !demo)) spawnBurst(parts, b.x + RUNNER_W / 2, b.y + RUNNER_H / 2, '#5FE1FF', e.racer.isPlayer ? 10 : 4)
        } else if (e.type === 'cast') {
          const color = getCharacter(e.racer.charId).color
          const cy = b.y + RUNNER_H / 2
          if (e.skill === 'quake') skillFx.push({ skill: 'quake', x: b.x + RUNNER_W / 2, y: feetY, g: b.g, tx: 0, ty: 0, color, at: wall })
          for (const t of e.targets) {
            const tb = t.body
            if (e.skill === 'uppercut') skillFx.push({ skill: 'uppercut', x: b.x + RUNNER_W, y: cy, g: tb.g, tx: tb.x + RUNNER_W / 2, ty: tb.g === 1 ? tb.y + RUNNER_H : tb.y, color, at: wall })
          }
          if (!demo && e.racer.isPlayer) {
            if (e.skill === 'quake') sfx.quake()
            else sfx.uppercut()
            flash = e.targets.length ? { kind: 'hit', at: race.time, skill: e.skill, name: e.targets[0].name, n: e.targets.length } : { kind: 'whiff', at: race.time, skill: e.skill }
            shake = Math.max(shake, e.skill === 'quake' ? 0.16 : 0.08)
            if (e.targets.length) {
              if (!online) hitstop = 0.06
              buzz(20)
              complete('hit')
            }
          }
        } else if (e.type === 'knockup') {
          if (!demo && e.racer.isPlayer) {
            sfx.knocked()
            flash = { kind: 'knocked', at: race.time, name: e.by, skill: e.skill }
            shake = Math.max(shake, 0.22)
            if (!online) hitstop = 0.09
            buzz([40, 30, 60])
          }
          // a ring where they were hit, so you see it land on anyone
          if (qualityRef.current !== 'low') spawnPerfect(parts, b.x + RUNNER_W / 2, b.y + RUNNER_H / 2, '#5FE1FF')
          if (qualityRef.current !== 'low') spawnDust(parts, b.x + RUNNER_W / 2, b.g === 1 ? b.y + RUNNER_H : b.y, b.g, 8, '#FFFFFF')
        } else if (e.type === 'emote') {
          emotes.set(e.racer.id, { i: e.emote, at: wall })
          if (!demo) sfx.emote()
        } else if (e.type === 'pad') {
          if (!demo && e.racer.isPlayer) {
            sfx.pad()
            complete('pad')
          }
          if (qualityRef.current !== 'low') spawnDust(parts, b.x + 4, feetY, b.g, 6, '#FFC928')
        } else if (e.type === 'knockout') {
          knocked = { name: e.racer.name, at: race.time, you: e.racer.isPlayer }
          spawnBurst(parts, b.x + RUNNER_W / 2, b.y + RUNNER_H / 2, e.racer.color, 14)
          if (!demo) sfx.knockout()
          if (e.racer.isPlayer) shake = 0.3
        } else if (e.type === 'perfect') {
          perfectAt = race.time
          if (!demo) sfx.perfect()
          complete('perfect')
          if (qualityRef.current !== 'low') spawnPerfect(parts, b.x + RUNNER_W / 2, b.y + RUNNER_H / 2, e.racer.color)
          shake = Math.max(shake, 0.08)
        } else if (e.type === 'land') {
          if (!demo) sfx.land()
          if (qualityRef.current !== 'low') spawnDust(parts, b.x + 4, feetY, b.g, 5)
        } else if (e.type === 'death') {
          spawnBurst(parts, b.x + RUNNER_W / 2, b.y + RUNNER_H / 2, e.racer.color, e.racer.isPlayer ? 18 : 8)
          if (e.racer.isPlayer && !demo) {
            sfx.death()
            shake = 0.25
            buzz(50)
          }
        } else if (e.type === 'checkpoint') {
          checkpointAt = race.time
          if (!demo) sfx.checkpoint()
          complete('checkpoint')
        } else if (e.type === 'finish') {
          if (e.racer.isPlayer && !demo) {
            sfx.finish()
            if (photo.until > wall) flashWhite = 1
          }
          // rivals sometimes celebrate, or grumble
          if (e.racer.ai && !e.racer.remote && !demo && Math.random() < 0.45) {
            const r = e.racer
            const i = e.position === 1 ? (Math.random() < 0.5 ? 0 : 1) : Math.random() < 0.5 ? 2 : 3
            setTimeout(() => race.emote(r, i), 500 + Math.random() * 900)
          }
        }
      }
      race.events.length = 0
    }

    const draw = () => {
      const rect = canvas.getBoundingClientRect()
      const q = qualityRef.current
      const dpr = q === 'low' ? 1 : Math.min(window.devicePixelRatio || 1, q === 'medium' ? 1.5 : 2)
      const w = Math.max(1, Math.round(rect.width * dpr))
      const h = Math.max(1, Math.round(rect.height * dpr))
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      const scale = fit === 'cover' ? Math.max(w / VIEW_W, h / VIEW_H) : Math.min(w / VIEW_W, h / VIEW_H)
      const ox = Math.round((w - VIEW_W * scale) / 2)
      const oy = Math.round((h - VIEW_H * scale) / 2)
      const sx = shake > 0 && !still ? (Math.random() - 0.5) * 6 * shake * scale : 0
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.fillStyle = '#11151B'
      g.fillRect(0, 0, w, h)
      g.setTransform(scale, 0, 0, scale, ox + sx, oy)
      g.imageSmoothingEnabled = false
      g.save()
      g.beginPath()
      g.rect(0, 0, VIEW_W, VIEW_H)
      g.clip()
      const showLights = !demo && (!started || race.time < 1.1)
      drawLevel(g, level, camX, { t: race.time, lights: showLights ? lights : undefined, showCheckpoints: config.checkpoints && !demo, quality: q, pads: race.arcade })
      // skill orbs: the ones you already took are gone for you
      if (race.skillsOn && !demo) {
        const i0 = Math.max(0, Math.floor(camX / CHUNK_W) - 1)
        for (let i = i0; i <= i0 + 2; i++) {
          const c = level.chunks[i]
          if (!c) continue
          for (const o of c.orbs) {
            if (o.x === race.player.orbX || o.x < camX - 10 || o.x > camX + VIEW_W + 10) continue
            drawOrb(g, o.x - camX, o.y, wall)
          }
        }
      }
      const gh = ghostAt(race.time)
      if (gh && started) {
        const flipped = gh.g === -1
        drawRunner(g, race.player.charId, gh.x - camX, gh.y, race.time, gh.done ? 'victory' : 'run', flipped, 0.32, 99, '#ffffff')
      }
      const order = [...race.racers].reverse()
      // sprint afterimages: each runner's own colour, longer in Overdrive
      if (q !== 'low' && started) {
        for (const r of order) {
          const hist = ghosts.get(r.id)
          if (!hist || r.sprint <= 0 || r.eliminated || r.body.dead) continue
          const ch = getCharacter(r.charId)
          const n = r.overdrive ? 4 : 2
          for (let k = n; k >= 1; k--) {
            const h = hist[Math.min(hist.length - 1, k * 2)]
            if (!h) continue
            drawRunner(g, r.charId, h.x - camX, h.y, r.anim, 'run', h.g === -1, (r.overdrive ? 0.34 : 0.24) * (1 - k / (n + 1)), 99, ch.color)
          }
        }
      }
      for (const r of order) {
        if (r.eliminated || r.body.dead) continue
        const ch = getCharacter(r.charId)
        const em = emotes.get(r.id)
        const emoting = em && wall - em.at < 1.8 ? em : null
        let pose: Pose = 'run'
        if (!started) pose = emoting ? EMOTES[emoting.i].pose : 'ready'
        else if (r.finished && race.time - (r.finishTime ?? 0) > 0.9) pose = emoting ? EMOTES[emoting.i].pose : 'victory'
        else if (r.knock > 0 || r.stumble > 0) pose = 'hit'
        else if (!r.body.grounded) pose = r.flipAge < 10 ? 'flip' : 'fall'
        else if (r.flipAge < 16) pose = 'land'
        // just back at a checkpoint (protection starts at 1.2s): settle in before running
        else if (r.protect > 0.95) pose = 'respawn'
        const blink = r.protect > 0 && Math.floor(wall * 12) % 2 === 0
        const alpha = blink ? 0.35 : r.isPlayer || demo ? 1 : 0.92
        drawRunner(g, r.charId, r.body.x - camX, r.body.y, r.anim, pose, r.body.g === -1, alpha, r.flipAge, ch.color)
        if (r.knock > 0) drawDizzy(g, r.body.x - camX + RUNNER_W / 2, r.body.g === -1 ? r.body.y + RUNNER_H + 14 : r.body.y - 14, wall)
        if (emoting && (!started || r.finished || r.isPlayer)) {
          const hasTag = online && !r.isPlayer && !r.ai
          drawBubble(g, emoteText(r.charId, emoting.i), r.body.x - camX + RUNNER_W / 2, r.body.y, r.body.g === -1, ch.color, wall - emoting.at, hasTag ? 14 : 0)
        }
        if (r.isPlayer && !demo) {
          const mx = Math.round(r.body.x - camX + RUNNER_W / 2)
          const flipped = r.body.g === -1
          const my = flipped ? Math.round(r.body.y + RUNNER_H + 15) : Math.round(r.body.y - 15)
          g.fillStyle = '#FFC928'
          g.beginPath()
          if (flipped) {
            g.moveTo(mx - 4, my + 4)
            g.lineTo(mx + 4, my + 4)
            g.lineTo(mx, my - 1)
          } else {
            g.moveTo(mx - 4, my - 4)
            g.lineTo(mx + 4, my - 4)
            g.lineTo(mx, my + 1)
          }
          g.closePath()
          g.fill()
        }
        if (online && !r.isPlayer && !r.ai) {
          // name tag over other people's runners
          const flipped = r.body.g === -1
          const tx = Math.round(r.body.x - camX + RUNNER_W / 2)
          const ty = flipped ? Math.round(r.body.y + RUNNER_H + 18) : Math.round(r.body.y - 12)
          g.font = 'bold 8px "JetBrains Mono", monospace'
          g.textAlign = 'center'
          g.textBaseline = flipped ? 'top' : 'bottom'
          const label = r.name.toUpperCase()
          const tw = Math.ceil(g.measureText(label).width) + 4
          g.fillStyle = 'rgba(17,21,27,0.8)'
          g.fillRect(tx - tw / 2, flipped ? ty - 1 : ty - 9, tw, 10)
          g.fillStyle = ch.color
          g.fillText(label, tx, ty)
        }
      }
      for (let i = skillFx.length - 1; i >= 0; i--) {
        const f = skillFx[i]
        const age = wall - f.at
        if (age > 0.3) {
          skillFx.splice(i, 1)
          continue
        }
        if (f.skill === 'quake') drawQuake(g, f.x - camX, f.y, QUAKE_RANGE, age, f.color)
        else drawUppercut(g, f.x - camX, f.y, f.tx - camX, f.ty, f.g, age, f.color)
      }
      drawParticles(g, parts, camX)
      if (config.rules === 'chase' && started) drawChaseWall(g, race.chaseX - camX, wall)
      if (q !== 'low' && started) {
        const sp = speedAt(level, race.player.body.x)
        const boosted = race.player.sprint > 0 ? 1 : race.player.boost > 0 ? 0.9 : race.player.slip ? 0.4 : 0
        drawSpeedLines(g, wall, Math.max(boosted, Math.min(1, (sp - 140) / 120)))
      }
      // Overdrive: the edges of the screen take your runner's colour
      if (!demo && race.player.overdrive && race.player.sprint > 0) {
        const c = getCharacter(race.player.charId).color
        g.save()
        g.globalAlpha = 0.22 + 0.06 * Math.sin(wall * 18)
        g.fillStyle = c
        g.fillRect(0, 0, VIEW_W, 6)
        g.fillRect(0, VIEW_H - 6, VIEW_W, 6)
        g.globalAlpha = 0.07
        g.fillRect(0, 0, VIEW_W, VIEW_H)
        g.restore()
      }
      // photo finish: letterbox bars while it plays, a white flash as you cross
      if (photo.until > wall) {
        g.fillStyle = '#11151B'
        g.fillRect(0, 0, VIEW_W, 22)
        g.fillRect(0, VIEW_H - 22, VIEW_W, 22)
      }
      if (flashWhite > 0) {
        g.save()
        g.globalAlpha = flashWhite * 0.7
        g.fillStyle = '#FFFFFF'
        g.fillRect(0, 0, VIEW_W, VIEW_H)
        g.restore()
      }
      g.restore()
    }

    const pushHud = () => {
      const cb = hudRef.current
      if (!cb) return
      const p = race.player
      const ranking = race.ranking()
      const hint = level.hints.find((h) => p.body.x >= h.x0 && p.body.x < h.x1) ?? null
      const li = tutorial ? Math.max(0, race.lesson) : -1
      const l = li >= 0 ? LESSONS[li] : null
      // Classic Gravity has no sprint at all, so its button never shows
      const taught = (u: 'sprint' | 'skill') => (u !== 'sprint' || race.arcade) && (!tutorial || LESSONS.findIndex((x) => x.unlock === u) <= li)
      cb({
        lesson: l ? { index: li, total: LESSONS.length, title: l.title, text: l.text, goal: l.goalText ?? null, done: !!l.goal && goalsDone.has(l.goal) } : null,
        unlocked: { sprint: taught('sprint'), skill: taught('skill') },
        danger,
        shielded: !p.body.dead && p.protect > 0 && p.deaths > 0,
        phase: race.over ? 'over' : started ? 'racing' : phaseT < lineupTime ? 'lineup' : 'countdown',
        wall,
        overdriveReady: p.meter >= 1 && p.sprint <= 0,
        overdrive: p.sprint > 0 && p.overdrive,
        flash,
        skill: p.skill,
        skillTarget: p.skill === 'uppercut' ? (race.skillTarget(p)?.name ?? null) : null,
        knockedUp: p.knock > 0,
        skills: race.skillsOn,
        photo: photo.until > wall,
        canEmote: !demo && (!started || p.finished || p.eliminated),
        lights,
        time: race.time,
        position: ranking.indexOf(p) + 1,
        racers: race.racers.length,
        progress: race.progressOf(p),
        distance: Math.max(0, Math.round((p.bestX - START_X) / 32)),
        speed: speedAt(level, p.body.x),
        dead: p.body.dead,
        respawnIn: Math.max(0, p.respawnTimer),
        finishedPos: p.finished ? race.finishOrder.indexOf(p) + 1 : null,
        eliminated: p.eliminated,
        airSwitch: p.body.airSwitch,
        grounded: p.body.grounded,
        hint: hint ? { title: hint.title, text: hint.text } : null,
        checkpointAt,
        perfectAt,
        perfects: p.perfects,
        boost: p.boost > 0,
        meter: p.meter,
        sprintReady: p.meter >= SPRINT_COST && p.sprint <= 0,
        sprinting: p.sprint > 0,
        slip: p.slip,
        sprintFinish: !level.endless && race.progressOf(p) > 0.9 && !p.finished,
        rules: config.rules,
        knockIn: config.rules === 'knockout' && !level.endless ? Math.max(0, race.nextKnock - race.time) : null,
        knocked,
        lives: race.livesLeft(p),
        maxLives: LIVES,
        chaseGap: config.rules === 'chase' && !p.finished && !p.eliminated ? Math.max(0, Math.round((p.body.x - race.chaseX) / 32)) : null,
        ghostGap: (() => {
          const gh = ghostAt(race.time)
          return gh && !p.finished ? Math.round((p.bestX - gh.x) / 32) : null
        })(),
        endless: level.endless,
        field: race.racers.map((r) => ({
          id: r.id,
          name: r.name,
          charId: r.charId,
          emote: (() => {
            const em = emotes.get(r.id)
            return em ? { text: emoteText(r.charId, em.i), at: em.at } : null
          })(),
          color: r.color,
          isPlayer: r.isPlayer,
          isHuman: !r.isPlayer && !r.ai && !!online,
          progress: race.progressOf(r),
          dead: r.body.dead,
          finished: r.finished,
          finishTime: r.finishTime,
          eliminated: r.eliminated,
        })),
      })
    }

    const frame = (now: number) => {
      if (cancelled) return
      raf = requestAnimationFrame(frame)
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      if (pausedRef.current) {
        fpsT = 0
        fpsN = 0
        lowFpsStreak = 0
        draw()
        return
      }
      wall += dt
      pullNet()
      // online: every device reads the lineup, lights and race clock off the room's shared clock
      const synced = online?.startAt ? racePhase(netNow(), online.startAt, lineupTime) : null
      if (!started) {
        phaseT = synced ? synced.phaseT : phaseT + dt
        // rivals emote on the start line (offline or host only; guests receive emotes via snapshots)
        if (!online || online.isHost) {
          for (const be of botEmotes) {
            if (be.at >= 0 && phaseT >= be.at && phaseT < lineupTime) {
              be.at = -1
              if (Math.random() < 0.6) race.emote(be.r, be.i)
            }
          }
        }
        const lp = phaseT - lineupTime
        const next = synced ? synced.lights : lp < 0.6 ? 0 : Math.min(4, Math.floor((lp - 0.6) / 0.7) + 1)
        if (next !== lights) {
          lights = next
          if (lights >= 1 && lights <= 3) sfx.beep()
          if (lights === 4) {
            sfx.go()
            started = true
            race.running = true
            race.grantStartProtect()
            fpsT = 0
            fpsN = 0
            lowFpsStreak = 0
          }
        }
      }
      // frame pacing: two consecutive 3s windows averaging under 30 fps steps graphics down a level
      if (started && !demo && !race.over && qualityRef.current !== 'low' && race.time > 1.5 && dt < 0.08) {
        fpsT += dt
        fpsN++
        if (fpsT >= 3) {
          if (fpsN / fpsT < 30) {
            lowFpsStreak++
            if (lowFpsStreak >= 2 && wall - lastDrop > 6) {
              lastDrop = wall
              lowFpsStreak = 0
              const next: Quality = qualityRef.current === 'high' ? 'medium' : 'low'
              qualityRef.current = next
              flash = { kind: 'gfx', at: race.time }
              dropRef.current?.(next)
            }
          } else {
            lowFpsStreak = 0
          }
          fpsT = 0
          fpsN = 0
        }
      }
      // Hitstop is visual-only — never skip the simulation or remaining racers freeze.
      if (hitstop > 0) {
        hitstop -= dt
      }
      // Photo finish is visual-only (letterbox). Never throttle the simulation —
      // 0.28x slow-mo froze remaining racers when someone else crossed first.
      const photoFx = !online && photo.until > wall
      if (started && !race.over) {
        const me = race.player
        if (photoFx && race.finishOrder.length > 0 && !race.finishOrder[0].isPlayer) {
          photo = { until: 0, done: photo.done }
        }
        if (!demo && !photo.done && level.finishX !== null && !me.finished && !me.eliminated && race.finishOrder.length === 0) {
          const toLine = level.finishX - me.body.x
          const sp = speedAt(level, me.body.x)
          if (toLine > 0 && toLine < sp * 0.3) {
            const rival = race.racers.some((r) => r !== me && !r.eliminated && !r.finished && !r.body.dead && Math.abs(r.body.x - me.body.x) < sp * 0.35)
            if (rival) {
              photo = { until: wall + 0.85, done: true }
              sfx.photo()
            }
          }
        }
        acc += dt
        // online: step until the race clock matches the shared clock, catching up after a stall
        const behind = synced ? synced.raceTime - race.time : 0
        if (synced) acc = Math.max(0, behind)
        const cap = synced ? (behind > 1 ? 30 : 8) : 5
        let steps = 0
        while (acc >= DT && steps < cap) {
          ensureAhead(2, 3)
          race.step()
          handleEvents()
          if (recording && !race.player.finished && race.time >= samples.length * GHOST_STEP && samples.length < 9000) {
            const pb = race.player.body
            samples.push([Math.round(pb.x * 10) / 10, Math.round(pb.y * 10) / 10, pb.g])
          }
          acc -= DT
          steps++
        }
        if (!synced && steps === cap) acc = 0
      }
      // Decoupled visual timing: sprite walk/flip cycles always advance on wall-clock dt
      race.tickVisuals(dt)
      if (online && !online.isHost) race.interpolateRemotes(now)
      // spread generation over frames: a hard section is proved across several of them
      buildAhead(4)
      pushNet(dt)
      handleEvents()
      updateParticles(parts, dt)
      if (shake > 0) shake = Math.max(0, shake - dt)
      if (flashWhite > 0) flashWhite = Math.max(0, flashWhite - dt * 2.5)
      // the race beat speeds up while you sprint
      if (!demo && started && !race.over && !race.player.finished && !race.player.eliminated) {
        const inPeak = !!level.chunks[Math.floor(race.player.body.x / CHUNK_W)]?.peak
        music.tick(dt, race.player.sprint > 0 ? (race.player.overdrive ? 2 : 1) : inPeak ? 1 : 0, photo.until > wall)
      }
      // peak sections: a warning a beat before the section starts
      if (!demo && started && !race.over) {
        const pb = race.player.body
        const reach = speedAt(level, pb.x) * 1.4
        const ci = Math.floor((pb.x + reach) / CHUNK_W)
        const c = level.chunks[ci]
        danger = !!c?.peak && c.x > pb.x && !race.player.finished
        if (danger && !warned.has(ci)) {
          warned.add(ci)
          sfx.danger()
        }
      }
      // tutorial goals that take a moment to do: running the ceiling, riding a draft
      if (tutorial && started && !race.over) {
        const pl = race.player
        ceilT = pl.body.grounded && pl.body.g === -1 && !pl.body.dead ? ceilT + dt : 0
        if (ceilT > 0.4) complete('ceiling')
        slipT = pl.slip ? slipT + dt : 0
        if (slipT > 0.5) complete('slip')
      }
      // positions for sprint afterimages
      for (const r of race.racers) {
        if (r.sprint <= 0) {
          ghosts.delete(r.id)
          continue
        }
        const h = ghosts.get(r.id) ?? []
        h.unshift({ x: r.body.x, y: r.body.y, g: r.body.g })
        if (h.length > 10) h.length = 10
        ghosts.set(r.id, h)
      }

      // player dust trail
      const p = race.player
      if (started && !demo && qualityRef.current !== 'low' && p.body.grounded && !p.body.dead && !p.finished) {
        dustT += dt
        if (dustT > 0.1) {
          dustT = 0
          spawnDust(parts, p.body.x + 2, p.body.g === 1 ? p.body.y + RUNNER_H : p.body.y, p.body.g, 1)
        }
      }

      // element trails: everyone on high, just you on medium
      const q = qualityRef.current
      if (started && q !== 'low') {
        for (const r of race.racers) {
          if (r.eliminated || r.body.dead || (q === 'medium' && !r.isPlayer)) continue
          if (Math.abs(r.body.x - camX - 320) > 380) continue
          const every = r.isPlayer ? (r.boost > 0 ? 0.02 : 0.045) : 0.1
          const t = (trailT.get(r.id) ?? 0) + dt
          if (t < every) {
            trailT.set(r.id, t)
            continue
          }
          trailT.set(r.id, 0)
          const ch = getCharacter(r.charId)
          spawnTrail(parts, ch.fx, ch.fxColors, r.body.x + 1, r.body.y + RUNNER_H * (0.35 + Math.random() * 0.4), r.body.g)
        }
      }

      // camera: a fixed look-ahead on the followed racer
      let subject = p
      const localDoneSpectating =
        !demo &&
        !level.endless &&
        (p.eliminated || p.finished) &&
        !race.over &&
        race.racers.some((r) => !r.isPlayer && !r.eliminated && !r.finished)
      // KO'd or finished: watch remaining racers until the race ends.
      if (demo || p.eliminated || localDoneSpectating) {
        const watchable = (r: (typeof race.racers)[number]) =>
          !r.isPlayer && !r.eliminated && !r.finished && !r.body.dead
        let picked =
          !demo && watchRef.current
            ? race.racers.find((r) => r.id === watchRef.current && watchable(r))
            : undefined
        if (!picked && !demo && (p.eliminated || p.finished)) {
          let lead: (typeof race.racers)[number] | undefined
          for (const r of race.racers) {
            if (!watchable(r)) continue
            if (!lead || r.body.x > lead.body.x) lead = r
          }
          picked = lead
          if (lead && !watchRef.current) watchRef.current = lead.id
        }
        if (picked) subject = picked
        else {
          // follow the leader, but only switch when someone is clearly ahead, so two runners
          // trading the lead do not swing the camera back and forth
          const held = race.racers.find((r) => r.id === followId && !r.eliminated && !r.finished && !r.body.dead)
          let best = held ?? subject
          for (const r of race.racers) {
            if (r.eliminated || r.finished || r.body.dead) continue
            if (r.body.x > best.body.x + (r === held || !held ? 0 : 48)) best = r
          }
          subject = best
        }
      }
      // a new subject is panned to, not cut to
      if (subject.id !== followId) {
        if (followId !== null) panT = 0.45
        followId = subject.id
      }
      panT = Math.max(0, panT - dt)
      // sprinting pulls the camera ahead so you see more of what's coming
      const leadTarget = subject.sprint > 0 && !subject.finished ? (subject.overdrive ? 105 : 135) : 170
      lead += (leadTarget - lead) * Math.min(1, dt * 5)
      const sxTarget = (subject.body.dead ? subject.lastCheckpoint : subject.body.x) - lead
      const k = subject.body.dead || panT > 0 ? Math.min(1, dt * 4) : Math.min(1, dt * 12)
      camX += (Math.max(START_X - 170, sxTarget) - camX) * k

      if (race.over && overAt === null) overAt = wall
      // Auto Final Standings — no button press; fire almost immediately after race.over.
      if (overAt !== null && !reported && wall - overAt > (demo ? 0.05 : 0.12)) {
        reported = true
        overRef.current?.({
          standings: race.standings(config.mode === 'tournament' ? TOURNAMENT_POINTS : undefined),
          mapId,
          mode: config.mode,
          time: race.player.finishTime ?? race.time,
          seed,
          length: config.length,
          track: config.track ?? 'normal',
          rules: config.rules,
          perfects: race.player.perfects,
          samples: recording && race.player.finished ? samples : undefined,
          lessons: tutorial
            ? (() => {
                const goals = LESSONS.filter((x) => x.goal)
                return { done: goals.filter((x) => goalsDone.has(x.goal!)).length, total: goals.length, missed: goals.filter((x) => !goalsDone.has(x.goal!)).map((x) => x.title) }
              })()
            : undefined,
        })
      }

      draw()
      // the live numbers: every frame, so the clock and speedometer run with the game
      const tick = tickRef.current
      if (tick && !demo) {
        const pl = race.player
        const x = pl.body.x
        if (started && !race.over && !pl.finished && !pl.body.dead && lastX !== null && dt > 0) {
          const dx = x - lastX
          // a respawn jumps you back: never read that as speed
          const v = dx >= 0 && dx < 200 ? dx / dt : liveSpeed
          liveSpeed += (v - liveSpeed) * Math.min(1, dt * 10)
        } else if (pl.body.dead || pl.finished || !started) {
          liveSpeed += (0 - liveSpeed) * Math.min(1, dt * 6)
        }
        lastX = x
        // a HUD error must never stop the race or the slower HUD update below
        try {
        tick({
          time: pl.finished ? (pl.finishTime ?? race.time) : race.time,
          kmh: Math.max(0, Math.round(liveSpeed / 1.5)),
          progress: race.progressOf(pl),
          distance: Math.max(0, Math.round((pl.bestX - START_X) / 32)),
          field: race.ranking().map((r) => ({
            id: r.id,
            progress: race.progressOf(r),
            gap: Math.round(((r.body.dead ? r.lastCheckpoint : r.body.x) - (pl.body.dead ? pl.lastCheckpoint : pl.body.x)) / 32),
            finished: r.finished,
            eliminated: r.eliminated,
            dead: r.body.dead,
          })),
        })
        } catch (err) {
          console.warn('HUD tick failed', err)
        }
      }
      hudT += dt
      if (hudT > 0.05) {
        hudT = 0
        pushHud()
      }
    }
    raf = requestAnimationFrame(frame)
    pushHud()

    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      switchRef.current = () => {}
      sprintFire.current = () => {}
      skillFire.current = () => {}
      emoteFire.current = () => {}
      endFire.current = () => {}
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed, configKey, demo, fit, ghost])

  useEffect(() => {
    if (demo) return
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || menuOpenRef.current || pausedRef.current || isUpright()) return
      const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code)
      if (n >= 0) {
        emoteFire.current(n)
        return
      }
      // your own bindings first, then the built-in keys (Settings in the main menu)
      const a = actionFor(e.code)
      if (!a) return
      e.preventDefault()
      if (a === 'skill') skillFire.current()
      else if (a === 'sprint') sprintFire.current()
      else switchRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [demo])

  return (
    <div
      ref={wrapRef}
      className={`no-touch ${className ?? ''}`}
      onPointerDown={(e) => {
        if (demo || menuOpenRef.current || pausedRef.current || isUpright()) return
        e.preventDefault()
        switchRef.current()
      }}
    >
      <canvas ref={canvasRef} className="pixelated block h-full w-full" />
    </div>
  )
}

/** A slanted speech tag over a runner: pops in, holds, fades. */
function drawBubble(g: CanvasRenderingContext2D, text: string, cx: number, bodyY: number, flipped: boolean, color: string, age: number, extraY = 0) {
  const a = age < 0.12 ? age / 0.12 : age > 1.5 ? Math.max(0, 1 - (age - 1.5) / 0.3) : 1
  if (a <= 0) return
  const rise = age < 0.12 ? (1 - age / 0.12) * 4 : 0
  g.save()
  g.globalAlpha = a
  g.font = 'bold 9px "JetBrains Mono", monospace'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  const label = text.toUpperCase()
  const w = Math.ceil(g.measureText(label).width) + 10
  const h = 13
  const y = flipped ? bodyY + RUNNER_H + 22 + extraY + rise : bodyY - 24 - extraY - rise
  const x = Math.round(cx - w / 2)
  g.fillStyle = '#11151B'
  g.beginPath()
  g.moveTo(x + 3, y - h / 2)
  g.lineTo(x + w + 1, y - h / 2)
  g.lineTo(x + w - 3, y + h / 2)
  g.lineTo(x - 1, y + h / 2)
  g.closePath()
  g.fill()
  g.fillStyle = color
  g.fillRect(x + 1, flipped ? y - h / 2 : y + h / 2 - 2, w - 2, 2)
  g.fillStyle = '#FFFFFF'
  g.fillText(label, Math.round(cx), Math.round(y))
  g.restore()
}
