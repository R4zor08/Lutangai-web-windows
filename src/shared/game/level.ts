import { CEIL_Y, CHUNK_W, COLS, DT, FLOOR_Y, RUNNER_H, TILE, VIEW_H } from './constants'
import { COMBOS, TRACKS, type FeatureKind, type GenParams, type MapDef, type TrackLevel } from './data'

import { createRng, hashSeed, type Rng } from './rng'
import { makeBody, stepBody, canSwitch, doSwitch, cloneBody, type Body, type Geo, type Mover, type Rect, type Spike } from './physics'

export type Chunk = {
  index: number
  x: number
  kind: 'start' | 'track' | 'finish' | 'runout' | 'safe'
  solids: Rect[]
  spikes: Spike[]
  movers: Mover[]
  /** platforms that should get hazard striping when drawn */
  floaters: Rect[]
  /** bands that flip gravity for you (Insane) */
  zones: Rect[]
  /** strips on a running surface that give a burst of speed */
  pads: Pad[]
  /** skill orbs floating over a running surface: run through one to pick up a knock-up skill */
  orbs: Orb[]
  /** a peak section: tougher than the stretch around it, announced before you reach it */
  peak?: boolean
  validated: boolean
}

/** What a tutorial lesson asks you to do. Checked off live as you do it. */
export type LessonGoal = 'flip' | 'ceiling' | 'airflip' | 'perfect' | 'pad' | 'slip' | 'sprint' | 'hit' | 'checkpoint'

export type Lesson = {
  title: string
  text: string
  /** what counts as done; none for a lesson that is just a read */
  goal?: LessonGoal
  goalText?: string
  /** obstacles per section; each entry is one 640px section */
  sections: FeatureKind[][]
  /** a boost pad on a clean run of each section */
  pad?: boolean
  /** a skill orb in each section (always an Uppercut in the tutorial) */
  orb?: boolean
  /** the sprint meter is topped up to this much as the lesson starts */
  meter?: number
  /** buttons that appear from this lesson on */
  unlock?: 'sprint' | 'skill'
}

/**
 * The tutorial, one lesson after another. Each gets two sections so there is
 * time to read the card and then a second go at the move.
 */
export const LESSONS: Lesson[] = [
  { title: 'Automatic running', text: 'Your runner moves on its own. You only control gravity.', sections: [[]] },
  { title: 'Flip gravity', text: 'Press Space, click or tap to flip. Cross the gap on the ceiling.', goal: 'flip', goalText: 'Flip gravity', sections: [['floorGap'], ['floorGap']] },
  { title: 'Ceiling running', text: 'Upside down is just another floor. Flip back before the ceiling ends.', goal: 'ceiling', goalText: 'Run along the ceiling', sections: [['ceilGap', 'floorGap'], ['floorGap', 'ceilGap']] },
  { title: 'Read the obstacles', text: 'Spikes, gaps and blocks close off one side. Pick the side that is clear.', sections: [['floorSpikes', 'hang', 'ceilSpikes'], ['pillar', 'floorGap', 'ceilSpikes']] },
  { title: 'Mid-air rescue', text: 'You get one flip in the air. Use it to change your mind before you land.', goal: 'airflip', goalText: 'Flip while airborne', sections: [['floorGap', 'ceilGap'], ['ceilGap', 'floorGap']] },
  { title: 'Perfect flips', text: 'Flip right at the edge of a hazard for a burst of speed and sprint charge.', goal: 'perfect', goalText: 'Land a perfect flip', sections: [['floorSpikes', 'ceilSpikes'], ['floorGap', 'ceilSpikes', 'floorSpikes']] },
  { title: 'Boost pads', text: 'Yellow strips on the track give a burst of speed. Stay on their side.', goal: 'pad', goalText: 'Hit a boost pad', pad: true, sections: [[], ['pillar']] },
  { title: 'Slipstream', text: 'Tuck in right behind Bolt on the same side. The draft charges your sprint.', goal: 'slip', goalText: 'Ride the slipstream', sections: [[], []] },
  { title: 'Sprint', text: 'Half a meter buys a sprint. Press Shift or tap Sprint. A full meter fires an Overdrive.', goal: 'sprint', goalText: 'Sprint once', meter: 0.6, unlock: 'sprint', sections: [[], ['floorGap']] },
  { title: 'Knock-ups', text: 'Run through the blue orb, then press E or tap Skill to launch Bolt off the track.', goal: 'hit', goalText: 'Launch Bolt', orb: true, unlock: 'skill', sections: [[], []] },
  { title: 'Checkpoints', text: 'Wipe out and you restart at the last flag, so a slip costs time, not the race.', goal: 'checkpoint', goalText: 'Pass a checkpoint', sections: [['floorGap'], ['ceilSpikes', 'floorGap']] },
  { title: 'Race to the flag', text: 'That is everything. Beat Bolt to the checkered gate.', sections: [['floorGap', 'ceilGap'], ['floorSpikes', 'hang']] },
]

/** The lesson that section i of the tutorial belongs to. */
export function lessonForChunk(i: number): number {
  let n = 1
  for (let k = 0; k < LESSONS.length; k++) {
    n += LESSONS[k].sections.length
    if (i < n) return k
  }
  return LESSONS.length - 1
}

/** The tutorial lesson at x, or -1 outside the tutorial. */
export function lessonAt(level: Level, x: number): number {
  if (!level.forced) return -1
  return lessonForChunk(Math.max(1, Math.floor((x + CHUNK_W * 0.15) / CHUNK_W)))
}

/** A skill orb: centred at (x, y), just off the floor (g 1) or the ceiling (g -1). */
export type Orb = { x: number; y: number; g: 1 | -1 }

/** A boost pad on the floor (g 1) or the ceiling (g -1). */
export type Pad = { x: number; w: number; y: number; g: 1 | -1 }

export type Level = {
  map: MapDef
  seed: number
  chunks: Chunk[]
  endless: boolean
  finishX: number | null
  speedBase: number
  speedGain: number
  speedMax: number
  /** checkpoints at the start of every track section */
  checkpoints: number[]
  hints: { x0: number; x1: number; title: string; text: string }[]
  genIndex: number
  rng: Rng
  difficultyAt: (i: number) => number
  forced?: FeatureKind[][]
  track: TrackLevel
  /** this race's obstacle mix: every kind's weight scaled at random, so each race leans differently */
  mood: Partial<Record<FeatureKind, number>>
  /** endless: chunks below this index have been recycled */
  recycledTo: number
  /** the chunk `generateFor` is partway through building, if any */
  building?: Generator<void, boolean>
}

const KINDS: FeatureKind[] = ['floorGap', 'ceilGap', 'floorSpikes', 'ceilSpikes', 'floorStep', 'ceilStep', 'pillar', 'hang', 'island', 'spikedIsland', 'mover', 'narrow', 'spikeWall', 'flipZone', 'popSpikes']

/** The same obstacle on the other side: floor becomes ceiling. */
function mirror(k: FeatureKind): FeatureKind {
  const pairs: Partial<Record<FeatureKind, FeatureKind>> = { floorGap: 'ceilGap', ceilGap: 'floorGap', floorSpikes: 'ceilSpikes', ceilSpikes: 'floorSpikes', floorStep: 'ceilStep', ceilStep: 'floorStep', pillar: 'hang', hang: 'pillar' }
  return pairs[k] ?? k
}

type Col = { f: number | null; c: number | null; fs: boolean; cs: boolean }
type Floater = { c0: number; c1: number; y: number; h: number; spikesTop: boolean; spikesBottom: boolean }
type MoverDef = { c0: number; c1: number; baseY: number; amp: number; period: number; phase: number }
type PopDef = { c0: number; c1: number; side: 'f' | 'c'; period: number; phase: number; on: number }
type ComboSet = { chance: number; sets: FeatureKind[][] }

export function speedAt(level: Level, x: number): number {
  return Math.min(level.speedMax, level.speedBase + level.speedGain * x)
}

// ---------- geometry queries -------------------------------------------------

const geoCache = new WeakMap<Level, Map<number, Geo>>()

export function geoAt(level: Level, x: number): Geo {
  const idx = Math.max(0, Math.floor(x / CHUNK_W))
  let cache = geoCache.get(level)
  if (!cache) {
    cache = new Map()
    geoCache.set(level, cache)
  }
  const hit = cache.get(idx)
  if (hit) return hit
  const solids: Rect[] = []
  const spikes: Spike[] = []
  const movers: Mover[] = []
  const zones: Rect[] = []
  for (let i = idx - 1; i <= idx + 1; i++) {
    const c = level.chunks[i]
    if (!c) continue
    solids.push(...c.solids)
    spikes.push(...c.spikes)
    movers.push(...c.movers)
    zones.push(...c.zones)
  }
  const geo = { solids, spikes, movers, zones }
  // only cache once the current and next chunks exist (or after the final runout chunk)
  if (level.chunks[idx] && (level.chunks[idx + 1] || level.chunks[idx].kind === 'runout')) cache.set(idx, geo)
  return geo
}

// ---------- column construction ---------------------------------------------

function openCols(): Col[] {
  return Array.from({ length: COLS }, () => ({ f: FLOOR_Y, c: CEIL_Y, fs: false, cs: false }))
}

function weightedPick(rng: Rng, w: Partial<Record<FeatureKind, number>>): FeatureKind {
  const entries = Object.entries(w).filter(([, v]) => (v ?? 0) > 0) as [FeatureKind, number][]
  const total = entries.reduce((s, [, v]) => s + v, 0)
  let r = rng.next() * total
  for (const [k, v] of entries) {
    r -= v
    if (r <= 0) return k
  }
  return entries[0][0]
}

function buildChunkCols(rng: Rng, gen: GenParams, d: number, forced?: FeatureKind[], combos?: ComboSet) {
  const cols = openCols()
  const floaters: Floater[] = []
  const movers: MoverDef[] = []
  const pops: PopDef[] = []
  const zoneCols: number[] = []
  const blocked = new Set<number>()
  const queue: FeatureKind[] = []
  let last: FeatureKind | null = null
  let curF = FLOOR_Y
  let curC = CEIL_Y
  const END = COLS - 3
  let i = 3
  let fi = 0
  const minRun = Math.max(2, Math.round(gen.minRun - d * 1.5))
  const fill = (a: number, b: number, patch: Partial<Col>) => {
    for (let k = a; k < Math.min(b, END); k++) cols[k] = { f: curF, c: curC, fs: false, cs: false, ...patch }
  }
  while (i < END) {
    // inside a combo the pieces come back to back
    const run = queue.length ? minRun : rng.int(minRun, minRun + 2 + Math.round((1 - gen.density) * 3))
    fill(i, i + run, {})
    i += run
    if (i >= END - 1) {
      fill(i, END, {})
      break
    }
    if (forced && fi >= forced.length) {
      fill(i, END, {})
      break
    }
    if (!forced && !queue.length && !rng.chance(0.35 + gen.density * 0.6 + d * 0.15)) continue
    let kind: FeatureKind
    if (forced) kind = forced[fi++]
    else if (queue.length) kind = queue.shift() as FeatureKind
    else if (combos && combos.sets.length && END - i > 14 && rng.chance(combos.chance)) {
      const flip = rng.chance(0.5)
      queue.push(...rng.pick(combos.sets).map((k) => (flip ? mirror(k) : k)))
      kind = queue.shift() as FeatureKind
    } else {
      kind = weightedPick(rng, gen.w)
      // never the same obstacle twice in a row
      if (kind === last) kind = weightedPick(rng, gen.w)
      if (rng.chance(0.3)) {
        const m = mirror(kind)
        if ((gen.w[m] ?? 0) > 0) kind = m
      }
    }
    last = kind
    const gw = Math.min(END - i, rng.int(gen.gapMin, gen.gapMax + Math.round(d)))
    switch (kind) {
      case 'floorGap':
        fill(i, i + gw, { f: null })
        i += gw
        break
      case 'ceilGap':
        fill(i, i + gw, { c: null })
        i += gw
        break
      case 'floorSpikes': {
        const w = Math.min(END - i, rng.int(1, 2 + Math.round(d * 2)))
        fill(i, i + w, { fs: true })
        i += w
        break
      }
      case 'ceilSpikes': {
        const w = Math.min(END - i, rng.int(1, 2 + Math.round(d * 2)))
        fill(i, i + w, { cs: true })
        i += w
        break
      }
      case 'floorStep': {
        const opts = [FLOOR_Y, FLOOR_Y - 32, FLOOR_Y - 64].filter((v) => v !== curF && v - curC >= 136)
        if (opts.length) curF = rng.pick(opts)
        break
      }
      case 'ceilStep': {
        const opts = [CEIL_Y, CEIL_Y + 32, CEIL_Y + 64].filter((v) => v !== curC && curF - v >= 136)
        if (opts.length) curC = rng.pick(opts)
        break
      }
      case 'pillar': {
        const w = Math.min(END - i, rng.int(1, 2))
        fill(i, i + w, { f: Math.max(curC + 64, 192) })
        i += w
        break
      }
      case 'hang': {
        const w = Math.min(END - i, rng.int(1, 2))
        fill(i, i + w, { c: Math.min(curF - 64, 168) })
        i += w
        break
      }
      case 'narrow': {
        const lead = 3
        const w = Math.min(END - i - lead, rng.int(3, 5))
        if (w < 2) break
        const mid = rng.pick([180, 192, 204])
        // floor rises first, then the ceiling closes in: a funnel you enter from above
        fill(i, i + lead, { f: mid + 36 })
        fill(i + lead, i + lead + w, { f: mid + 36, c: mid - 36 })
        const sp = i + lead + rng.int(1, Math.max(1, w - 1))
        if (sp < END && d > 0.4) cols[sp] = { ...cols[sp], [rng.chance(0.5) ? 'fs' : 'cs']: true } as Col
        i += lead + w
        break
      }
      case 'island':
      case 'spikedIsland': {
        const w = Math.min(END - i - 1, rng.int(4, 6))
        if (w < 3) break
        fill(i, i + w + 1, { f: null, c: null })
        const y = rng.pick([156, 168, 180])
        // on a hard stretch a plain bridge can come spiked too
        const spiked = kind === 'spikedIsland' || (d > 0.85 && rng.chance((d - 0.85) * 0.6))
        const top = spiked && rng.chance(0.5)
        floaters.push({ c0: i - 1, c1: i + w + 1, y, h: 24, spikesTop: spiked && top, spikesBottom: spiked && !top })
        i += w + 1
        break
      }
      case 'mover': {
        const w = Math.min(END - i - 1, rng.int(4, 6))
        if (w < 3) break
        fill(i, i + w, { f: null, c: null })
        // harder sections swing further and faster
        const h = Math.min(1, d)
        movers.push({ c0: i, c1: i + w, baseY: rng.pick([168, 180]), amp: rng.int(28, 40 + Math.round(h * 16)), period: rng.range(2.4 - h * 0.5, 3.4 - h * 0.7), phase: rng.range(0, 3) })
        i += w
        break
      }
      case 'spikeWall': {
        // both sides spiked: switch just before and cross it in the air
        const w = Math.min(END - i, rng.int(2, 3))
        fill(i, i + w, { fs: true, cs: true })
        i += w
        break
      }
      case 'flipZone': {
        const w = Math.min(END - i, 3)
        fill(i, i + w, {})
        for (let k = i; k < i + w; k++) blocked.add(k)
        zoneCols.push(i + 1)
        i += w
        break
      }
      case 'popSpikes': {
        const w = Math.min(END - i, rng.int(2, 3))
        fill(i, i + w, {})
        for (let k = i; k < i + w; k++) blocked.add(k)
        const h = Math.min(1, d)
        pops.push({ c0: i, c1: i + w, side: rng.chance(0.5) ? 'f' : 'c', period: rng.range(1.3 - h * 0.2, 2.1 - h * 0.4), phase: rng.range(0, 2), on: rng.range(0.4, 0.55 + h * 0.05) })
        i += w
        break
      }
    }
  }
  // exit connector back to default heights (always a drop, never a wall)
  for (let k = END; k < COLS; k++) cols[k] = { f: FLOOR_Y, c: CEIL_Y, fs: false, cs: false }
  return { cols, floaters, movers, zoneCols, pops, blocked }
}

function colsToGeometry(x0: number, cols: Col[], floaters: Floater[], moverDefs: MoverDef[], pops: PopDef[] = []) {
  const solids: Rect[] = []
  const spikes: Spike[] = []
  const floaterRects: Rect[] = []
  const deep = VIEW_H + 64
  let a = 0
  while (a < cols.length) {
    let b = a
    while (b + 1 < cols.length && cols[b + 1].f === cols[a].f) b++
    const f = cols[a].f
    if (f !== null) solids.push({ x: x0 + a * TILE, y: f, w: (b - a + 1) * TILE, h: deep - f })
    a = b + 1
  }
  a = 0
  while (a < cols.length) {
    let b = a
    while (b + 1 < cols.length && cols[b + 1].c === cols[a].c) b++
    const c = cols[a].c
    if (c !== null) solids.push({ x: x0 + a * TILE, y: -64, w: (b - a + 1) * TILE, h: c + 64 })
    a = b + 1
  }
  cols.forEach((col, k) => {
    if (col.fs && col.f !== null) spikes.push({ x: x0 + k * TILE, y: col.f - 10, w: TILE, h: 10, dir: 'up' })
    if (col.cs && col.c !== null) spikes.push({ x: x0 + k * TILE, y: col.c, w: TILE, h: 10, dir: 'down' })
  })
  for (const p of pops) {
    const col = cols[p.c0]
    const timing = { period: p.period, phase: p.phase, on: p.on }
    const w = (p.c1 - p.c0) * TILE
    if (p.side === 'f' && col.f !== null) spikes.push({ x: x0 + p.c0 * TILE, y: col.f - 10, w, h: 10, dir: 'up', ...timing })
    if (p.side === 'c' && col.c !== null) spikes.push({ x: x0 + p.c0 * TILE, y: col.c, w, h: 10, dir: 'down', ...timing })
  }
  for (const fl of floaters) {
    const r = { x: x0 + fl.c0 * TILE, y: fl.y, w: (fl.c1 - fl.c0) * TILE, h: fl.h }
    solids.push(r)
    floaterRects.push(r)
    const sx = x0 + (fl.c0 + 2) * TILE
    const sw = Math.max(TILE, (fl.c1 - fl.c0 - 4) * TILE)
    if (fl.spikesTop) spikes.push({ x: sx, y: fl.y - 10, w: sw, h: 10, dir: 'up' })
    if (fl.spikesBottom) spikes.push({ x: sx, y: fl.y + fl.h, w: sw, h: 10, dir: 'down' })
  }
  const movers: Mover[] = moverDefs.map((m) => ({
    x: x0 + m.c0 * TILE,
    w: (m.c1 - m.c0) * TILE,
    h: 20,
    baseY: m.baseY,
    amp: m.amp,
    period: m.period,
    phase: m.phase,
  }))
  return { solids, spikes, movers, floaterRects }
}

function openChunk(index: number, kind: Chunk['kind']): Chunk {
  const x = index * CHUNK_W
  const g = colsToGeometry(x, openCols(), [], [])
  return { index, x, kind, solids: g.solids, spikes: g.spikes, movers: g.movers, floaters: g.floaterRects, zones: [], pads: [], orbs: [], validated: true }
}

function zoneRects(x0: number, zoneCols: number[]): Rect[] {
  return zoneCols.map((c) => ({ x: x0 + c * TILE + 8, y: -64, w: 16, h: VIEW_H + 128 }))
}

/** Boost pads on clean flat runs: at least 4 safe columns on one surface. */
function placePads(rng: Rng, x0: number, cols: Col[], chance: number, blocked = new Set<number>()): Pad[] {
  const pads: Pad[] = []
  for (const g of [1, -1] as const) {
    let a = 3
    while (a < cols.length - 4) {
      const surf = (k: number) => (g === 1 ? cols[k].f : cols[k].c)
      const safe = (k: number) => !blocked.has(k) && surf(k) !== null && !(g === 1 ? cols[k].fs : cols[k].cs) && surf(k) === surf(a)
      if (!safe(a)) {
        a++
        continue
      }
      let b = a
      while (b + 1 < cols.length - 3 && safe(b + 1)) b++
      if (b - a + 1 >= 4 && rng.chance(chance)) {
        const y = surf(a) as number
        pads.push({ x: x0 + (a + 1) * TILE, w: TILE * 2, y, g })
      }
      a = b + 1
    }
  }
  // one pad per chunk keeps them a reward, not the floor
  return pads.length > 1 ? [rng.pick(pads)] : pads
}

/**
 * At most one skill orb per chunk, on a clean run that does not share a pad.
 * Drawn from its own seed so adding orbs never changes a track's layout.
 */
function placeOrbs(rng: Rng, x0: number, cols: Col[], pads: Pad[], always = false, blocked = new Set<number>()): Orb[] {
  if (!always && !rng.chance(0.5)) return []
  const spots: Orb[] = []
  for (const g of [1, -1] as const) {
    for (let a = 4; a < cols.length - 5; a++) {
      const surf = (k: number) => (g === 1 ? cols[k].f : cols[k].c)
      const ok = [a - 1, a, a + 1].every((k) => !blocked.has(k) && surf(k) !== null && !(g === 1 ? cols[k].fs : cols[k].cs) && surf(k) === surf(a))
      if (!ok) continue
      const cx = x0 + a * TILE + TILE / 2
      if (pads.some((p) => p.g === g && cx > p.x - TILE && cx < p.x + p.w + TILE)) continue
      const s = surf(a) as number
      spots.push({ x: cx, y: g === 1 ? s - 11 : s + 11, g })
    }
  }
  return spots.length ? [rng.pick(spots)] : []
}

// ---------- validation --------------------------------------------------------

/**
 * Proves a chunk can be cleared with the real physics (`stepBody`: the same run speed,
 * gravity, switch kick and 12×18 collision box every racer uses): a breadth-first search
 * over switch / no-switch decisions every 0.1 s, from a floor entry, a ceiling entry and
 * the checkpoint respawn spot, arriving at every phase of the chunk's moving platforms
 * and pop-up spikes. Rejects anything impossible.
 */
export function validateChunk(chunk: Chunk, speed: number): boolean {
  return drain(proveChunk(chunk, speed))
}

/** `validateChunk`, one search at a time: yields between searches so it can be spread over frames. */
function* proveChunk(chunk: Chunk, speed: number): Generator<void, boolean> {
  if (!(yield* search0(chunk, speed))) return false
  // timing obstacles (moving platforms, pop-up spikes) are proved again at sprint pace:
  // arriving faster shifts every timing window, and a sprint must never make a section impossible
  if (isTimed(chunk) && !(yield* search0(chunk, speed * SPRINT_CHECK))) return false
  return true
}

/** Runs a stepwise proof to the end in one go. */
function drain<T>(it: Generator<void, T>): T {
  let r = it.next()
  while (!r.done) r = it.next()
  return r.value
}

/** Speed multiplier timing-sensitive chunks are also proved at: a sprint's top speed. */
export const SPRINT_CHECK = 1.4

function isTimed(chunk: Pick<Chunk, 'movers' | 'spikes'>): boolean {
  return chunk.movers.length > 0 || chunk.spikes.some((s) => !!s.period)
}

/**
 * Arrival times to prove a chunk at. A racer can reach a section at any moment, so a
 * timed section is tried at `n` evenly spaced points across its longest cycle (a mover
 * swings over 2.4–3.4 s, pop-up spikes cycle over 0.9–2.1 s); an untimed one needs one.
 */
export function arrivalTimes(chunk: Pick<Chunk, 'movers' | 'spikes'>, n = 8): number[] {
  if (!isTimed(chunk)) return [0]
  let period = 0
  for (const m of chunk.movers) period = Math.max(period, m.period)
  for (const s of chunk.spikes) if (s.period) period = Math.max(period, s.period)
  return Array.from({ length: n }, (_, k) => (k * period) / n)
}

/** Where a racer respawns in a section: its checkpoint, on the floor, gravity down (see Race.respawn). */
export const RESPAWN_DX = 16

/**
 * Proves the seam between two generated chunks: a run that enters `prev`, from the floor
 * or the ceiling, can carry on through `prev` and into `next`. Uses the real geometry of
 * both, so a layout that is fine alone but impossible after its neighbour is caught.
 *
 * The run starts at `prev`'s entry, where both sides are open track, rather than partway
 * in: a body dropped mid-chunk at floor or ceiling height often starts inside a step, a
 * pillar or over a gap, which failed seams that were perfectly clearable.
 */
export function validateSeam(prev: Chunk, next: Chunk, speed: number): boolean {
  return drain(proveSeam(prev, next, speed))
}

function* proveSeam(prev: Chunk, next: Chunk, speed: number): Generator<void, boolean> {
  const pad: Rect[] = [
    { x: prev.x - CHUNK_W, y: FLOOR_Y, w: CHUNK_W, h: 128 },
    { x: prev.x - CHUNK_W, y: -64, w: CHUNK_W, h: CEIL_Y + 64 },
    { x: next.x + CHUNK_W, y: FLOOR_Y, w: CHUNK_W, h: 128 },
    { x: next.x + CHUNK_W, y: -64, w: CHUNK_W, h: CEIL_Y + 64 },
  ]
  const geo: Geo = {
    solids: [...pad, ...prev.solids, ...next.solids],
    spikes: [...prev.spikes, ...next.spikes],
    movers: [...prev.movers, ...next.movers],
    zones: [...prev.zones, ...next.zones],
  }
  // timed obstacles on either side of the seam are crossed at several phases too
  const times = arrivalTimes(geo, 3)
  const speeds = isTimed(geo) ? [speed, speed * SPRINT_CHECK] : [speed]
  const goalX = next.x + CHUNK_W * 0.5
  for (const sp of speeds) {
    for (const t0 of times) {
      for (const g of [1, -1] as const) {
        const start = makeBody(prev.x - 24, g === 1 ? FLOOR_Y - RUNNER_H : CEIL_Y, g)
        if (!search(start, geo, t0, sp, goalX)) return false
        yield
      }
    }
  }
  return true
}

function* search0(chunk: Chunk, speed: number): Generator<void, boolean> {
  const pad: Rect[] = [
    { x: chunk.x - CHUNK_W, y: FLOOR_Y, w: CHUNK_W, h: 128 },
    { x: chunk.x - CHUNK_W, y: -64, w: CHUNK_W, h: CEIL_Y + 64 },
    { x: chunk.x + CHUNK_W, y: FLOOR_Y, w: CHUNK_W, h: 128 },
    { x: chunk.x + CHUNK_W, y: -64, w: CHUNK_W, h: CEIL_Y + 64 },
  ]
  const geo: Geo = { solids: [...pad, ...chunk.solids], spikes: chunk.spikes, movers: chunk.movers, zones: chunk.zones }
  for (const t0 of arrivalTimes(chunk)) {
    // floor entry, ceiling entry, and a respawn at this section's checkpoint
    const starts = [
      makeBody(chunk.x - 24, FLOOR_Y - RUNNER_H, 1),
      makeBody(chunk.x - 24, CEIL_Y, -1),
      makeBody(chunk.x + RESPAWN_DX, FLOOR_Y - RUNNER_H, 1),
    ]
    for (const start of starts) {
      if (!search(start, geo, t0, speed, chunk.x + CHUNK_W + 8)) return false
      yield
    }
  }
  return true
}

function search(start: Body, geo: Geo, t0: number, speed: number, goalX: number): boolean {
  let states: Body[] = [start]
  let t = t0
  const STEPS = 6
  for (let iter = 0; iter < 200; iter++) {
    const next: Body[] = []
    const seen = new Set<string>()
    for (const s of states) {
      for (let a = 0; a < 2; a++) {
        if (a === 1 && !canSwitch(s)) continue
        const c = cloneBody(s)
        if (a === 1) doSwitch(c)
        let ok = true
        for (let k = 0; k < STEPS; k++) {
          stepBody(c, geo, t + k * DT, speed)
          if (c.dead || c.blocked) {
            ok = false
            break
          }
        }
        if (!ok) continue
        if (c.x >= goalX && c.y >= CEIL_Y - 2 && c.y + RUNNER_H <= FLOOR_Y + 2) return true
        // every state shares the same x (same speed, blocked runs are dropped), so states that
        // match on y, vy, gravity and the air switch are the same runner. Kept fine-grained:
        // merging states that only look alike could prove a route that does not exist
        const key = `${Math.round(c.y)}|${Math.round(c.vy / 15)}|${c.g}|${c.airSwitch ? 1 : 0}|${c.grounded ? 1 : 0}`
        if (seen.has(key)) continue
        seen.add(key)
        next.push(c)
      }
    }
    if (!next.length) return false
    states = next.length > 160 ? next.slice(0, 160) : next
    t += STEPS * DT
  }
  return false
}

// ---------- level assembly -----------------------------------------------------

export type LevelOptions = {
  map: MapDef
  seed: number
  lengthScale?: number
  speedScale?: number
  tutorial?: boolean
  track?: TrackLevel
}

/**
 * The generator's version. It is part of every seed hash, so the same seed builds the same
 * track on every device running this version (online races, the daily run, ghosts) and a
 * different one after the generator changes. Saved ghosts are keyed by it.
 */
export const GEN_VERSION = 'g5'

export function createLevel(opts: LevelOptions): Level {
  const { map, seed } = opts
  const track = opts.tutorial ? 'normal' : (opts.track ?? 'normal')
  // normal keeps the original hash so saved ghosts and the daily track stay the same
  // 'g3': obstacles follow each map's tier; ghosts from older generators are keyed apart
  // 'g4': timing obstacles are also proved at sprint pace and every seam is checked
  // 'g5': every phase of a timed obstacle, respawn spots and timed seams are proved too
  const rng = createRng(hashSeed(seed, map.id, track, GEN_VERSION))
  const speedScale = (opts.speedScale ?? 1) * TRACKS[track].speed
  const mood: Partial<Record<FeatureKind, number>> = {}
  for (const k of KINDS) mood[k] = rng.range(0.35, 1.9)
  const level: Level = {
    mood,
    track,
    map,
    seed,
    chunks: [],
    endless: !!map.endless,
    finishX: null,
    speedBase: map.speed * speedScale,
    speedGain: map.endless ? 0.0022 : 0,
    speedMax: map.endless ? Math.round(290 * speedScale) : map.speed * speedScale,
    checkpoints: [],
    hints: [],
    genIndex: 0,
    rng,
    difficultyAt: (i) => tierDifficulty(map, i),
    recycledTo: 0,
  }
  if (opts.tutorial) {
    // section 0 is the start line; every lesson's sections follow in order
    level.forced = [[], ...LESSONS.flatMap((l) => l.sections)]
  }
  return level
}

export function totalChunks(level: Level, lengthScale = 1): number {
  if (level.forced) return level.forced.length
  return Math.max(6, Math.round(level.map.chunks * lengthScale))
}

/**
 * Generates the next chunk in one go. Returns false once a finite level is complete.
 * Finishes a chunk `generateFor` left half-built first, so the two can be mixed freely.
 */
export function generateNext(level: Level, total: number): boolean {
  const it = level.building ?? chunkSteps(level, total)
  level.building = undefined
  return drain(it)
}

/**
 * Builds track for up to `ms` milliseconds, then stops, possibly partway through a chunk,
 * and carries on from there next call. Called once a frame so proving a hard section never
 * stalls a frame. The chunks come out exactly as `generateNext` makes them: the same rng
 * draws in the same order, so every device still builds the same track from the same seed.
 * Returns false once a finite level is complete.
 */
export function generateFor(level: Level, total: number, ms: number): boolean {
  const end = performance.now() + ms
  for (;;) {
    const it = (level.building ??= chunkSteps(level, total))
    let r = it.next()
    while (!r.done && performance.now() < end) r = it.next()
    if (!r.done) return true
    level.building = undefined
    if (!r.value) return false
    if (performance.now() >= end) return true
  }
}

function* chunkSteps(level: Level, total: number): Generator<void, boolean> {
  const i = level.genIndex
  if (!level.endless && i >= total + 2) return false
  let chunk: Chunk
  if (i === 0) {
    chunk = openChunk(0, 'start')
  } else if (!level.endless && i === total) {
    chunk = openChunk(i, 'finish')
    level.finishX = chunk.x + 224
  } else if (!level.endless && i > total) {
    chunk = openChunk(i, 'runout')
  } else {
    chunk = yield* makeTrackChunk(level, i)
  }
  const every = TRACKS[level.track].cpEvery
  if (i === 1 || ((chunk.kind === 'track' || chunk.kind === 'safe') && (i - 1) % every === 0)) level.checkpoints.push(chunk.x + RESPAWN_DX)
  level.chunks.push(chunk)
  level.genIndex++
  return true
}

function* makeTrackChunk(level: Level, i: number): Generator<void, Chunk> {
  const x = i * CHUNK_W
  const tune = TRACKS[level.track]
  const lesson = level.forced ? LESSONS[lessonForChunk(i)] : null
  const peak = !level.forced && isPeak(level, i)
  const d = Math.max(0, Math.min(1.5, level.difficultyAt(i) + tune.d + (peak ? PEAK_BONUS : 0)))
  const speed = Math.min(level.speedMax, level.speedBase + level.speedGain * (x + CHUNK_W))
  const forced = level.forced ? level.forced[i] : undefined
  const gen = genFor(level.map.gen, tune, level.mood, d)
  const chains = forced ? undefined : combosFor(level, gen, d, peak)
  for (let attempt = 0; attempt < 14; attempt++) {
    const easing = attempt > 8 ? 0.5 : 1
    const combos = attempt > 8 ? undefined : chains
    const { cols, floaters, movers, zoneCols, pops, blocked } = buildChunkCols(level.rng, { ...gen, density: gen.density * easing }, d * easing, forced, combos)
    const g = colsToGeometry(x, cols, floaters, movers, pops)
    const chunk: Chunk = {
      index: i,
      x,
      kind: 'track',
      solids: g.solids,
      spikes: g.spikes,
      movers: g.movers,
      floaters: g.floaterRects,
      zones: zoneRects(x, zoneCols),
      pads: forced ? (lesson?.pad ? placePads(level.rng, x, cols, 1, blocked) : []) : placePads(level.rng, x, cols, tune.pads, blocked),
      orbs: [],
      peak,
      validated: false,
    }
    const prev = level.chunks[i - 1]
    if ((yield* proveChunk(chunk, speed)) && (!prev || prev.kind !== 'track' || (yield* proveSeam(prev, chunk, speed)))) {
      chunk.validated = true
      if (!forced || lesson?.orb) chunk.orbs = placeOrbs(createRng(hashSeed(level.seed, 'orb', i)), x, cols, chunk.pads, !!lesson?.orb, blocked)
      return chunk
    }
  }
  return openChunk(i, 'safe')
}

/**
 * The map's own difficulty at section i, from its tier's ramp: an Easy map climbs
 * gently, an Expert map opens near where Hard maps finish. Endless climbs the whole
 * range over its first 60 sections and keeps it there.
 */
function tierDifficulty(map: MapDef, i: number): number {
  const [from, to] = map.ramp
  const t = map.endless ? Math.min(1, i / 60) : Math.min(1, i / Math.max(1, map.chunks - 1))
  // ease-in: the opening stays readable, the back half bites
  return from + (to - from) * (t * (0.6 + 0.4 * t))
}

/** How much harder a peak section is than the stretch around it. */
const PEAK_BONUS = 0.25

/**
 * Peak sections: every fifth one on a race map, every fourth in endless, is a
 * tougher stretch built mostly from chains. Never the first two, so the start is clean.
 */
function isPeak(level: Level, i: number): boolean {
  return peakAt(level.endless, i)
}

function peakAt(endless: boolean, i: number): boolean {
  if (i < 3) return false
  return i % (endless ? 4 : 5) === 0
}

/**
 * How hard each section of a map is on a given track, start to finish, for the
 * Race Setup graph. Endless shows its first 60 sections, where the climb happens.
 */
export function difficultyCurve(map: MapDef, track: TrackLevel): { d: number; peak: boolean }[] {
  const n = map.endless ? 60 : Math.max(1, map.chunks - 1)
  const out: { d: number; peak: boolean }[] = []
  for (let i = 1; i <= n; i++) {
    const peak = peakAt(!!map.endless, i)
    out.push({ d: Math.max(0, Math.min(1.5, tierDifficulty(map, i) + TRACKS[track].d + (peak ? PEAK_BONUS : 0))), peak })
  }
  return out
}

/**
 * Obstacles the map only brings in once the race is hard enough, so they
 * escalate through it instead of all showing up in the first section.
 * The track's own extras (Hard and Insane) skip this.
 */
const UNLOCK: Partial<Record<FeatureKind, number>> = {
  spikedIsland: 0.55,
  mover: 0.45,
  narrow: 0.4,
  popSpikes: 0.7,
  spikeWall: 1.0,
}

/** The track's chains and the map's own, kept to obstacles this section can build. */
function combosFor(level: Level, gen: GenParams, d: number, peak: boolean): ComboSet {
  const track = COMBOS[level.track]
  const map = level.map
  const allowed = (k: FeatureKind) => (gen.w[k] ?? 0) > 0 || (gen.w[mirror(k)] ?? 0) > 0
  const sets = [...track.sets, ...map.combos].filter((s) => s.every(allowed))
  // chains come more often as the race gets harder, and dominate a peak
  const chance = Math.max(track.chance, map.comboChance) * (0.6 + 0.6 * Math.min(1, d)) + (peak ? 0.35 : 0)
  return { chance: Math.min(0.85, chance), sets }
}

function genFor(base: GenParams, tune: (typeof TRACKS)[TrackLevel], mood: Partial<Record<FeatureKind, number>>, d: number): GenParams {
  let w: Partial<Record<FeatureKind, number>> = { ...base.w }
  for (const [k, at] of Object.entries(UNLOCK) as [FeatureKind, number][]) if (w[k] && d < at) delete w[k]
  if (tune.only) {
    w = Object.fromEntries(tune.only.map((k) => [k, base.w[k] ?? 1])) as Partial<Record<FeatureKind, number>>
  }
  if (tune.extra) for (const [k, v] of Object.entries(tune.extra) as [FeatureKind, number][]) w[k] = Math.max(w[k] ?? 0, v)
  for (const k of Object.keys(w) as FeatureKind[]) w[k] = (w[k] ?? 0) * (mood[k] ?? 1)
  return {
    ...base,
    w,
    density: Math.max(0.15, Math.min(0.98, base.density + tune.density)),
    minRun: Math.max(2, base.minRun + (tune.density < 0 ? 1 : tune.density > 0.2 ? -1 : 0)),
  }
}

/**
 * Endless: frees every chunk wholly behind `keepFromX`, keeping one more chunk as a
 * margin. Pass the furthest-back point any racer still needs: its position, its last
 * checkpoint (where it would respawn) or the camera. Returns how many were freed.
 */
export function recycleChunks(level: Level, keepFromX: number): number {
  if (!level.endless) return 0
  const upTo = Math.min(level.chunks.length - 3, Math.floor(keepFromX / CHUNK_W) - 1)
  let freed = 0
  const cache = geoCache.get(level)
  for (let i = level.recycledTo; i < upTo; i++) {
    if (level.chunks[i]) {
      // a hole, not a shift: chunk i stays at index i, so every lookup by x still works
      delete level.chunks[i]
      freed++
    }
    cache?.delete(i)
    cache?.delete(i + 1)
  }
  if (upTo > level.recycledTo) level.recycledTo = upTo
  // checkpoints behind the freed stretch can never be respawned at again
  const cut = upTo * CHUNK_W
  while (level.checkpoints.length > 1 && level.checkpoints[1] < cut) level.checkpoints.shift()
  return freed
}

/** Chunks currently held in memory. */
export function liveChunks(level: Level): number {
  let n = 0
  for (let i = level.recycledTo; i < level.chunks.length; i++) if (level.chunks[i]) n++
  return n
}

