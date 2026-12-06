/**
 * What the game remembers on this device: the runner you play as, the race you
 * set up last, lifetime stats, best ghost per map and the daily run.
 * Stored in localStorage; every read is defensive so a cleared or old store just resets.
 */
import type { TrackLevel } from './data'
import { GEN_VERSION } from './level'
import type { RaceConfig, RaceLength } from './race'

const KEY = 'lutangai.profile.v1'

/** One ghost sample: x, y, gravity. Taken every GHOST_STEP seconds. */
export type GhostSample = [number, number, 1 | -1]
export const GHOST_STEP = 1 / 15

export type Ghost = {
  seed: number
  mapId: string
  length: RaceLength
  charId: string
  time: number
  samples: GhostSample[]
  track?: TrackLevel
}

/** Lightweight leaderboard row — survives even when ghost samples fail to persist. */
export type PersonalBest = {
  time: number
  charId: string
  nickname: string
  recordedAt: string
  position: number
  mode: RaceConfig['mode']
  mapId: string
  length: RaceLength
  track: TrackLevel
}

export type Profile = {
  charId: string
  nickname: string
  last: { mode: RaceConfig['mode']; mapId: string; length: RaceLength } | null
  stats: { races: number; wins: number; bestEndless: number; switches: number; perfects: number; cupWins: number; insane: number; podiums: number }
  ghosts: Record<string, Ghost>
  /** mapId:length:track → personal best for Leaderboards */
  personalBests?: Record<string, PersonalBest>
  /** best time on today's daily track, keyed by date, and whether today's challenge is done */
  daily: { date: string; best: number | null; done?: boolean }
  /** the outfit each runner wears, by runner id */
  outfits: Record<string, string>
  /** finished the tutorial at least once */
  tutorialDone?: boolean
  /** one-time notes already shown, by id */
  seen?: string[]
  /** the main menu item last highlighted */
  menuItem?: string
}

const EMPTY: Profile = {
  charId: 'ember',
  nickname: 'Runner',
  last: null,
  stats: { races: 0, wins: 0, bestEndless: 0, switches: 0, perfects: 0, cupWins: 0, insane: 0, podiums: 0 },
  ghosts: {},
  personalBests: {},
  daily: { date: '', best: null },
  outfits: {},
}

let cache: Profile | null = null

export function loadProfile(): Profile {
  if (cache) return cache
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null
    const p = raw ? (JSON.parse(raw) as Partial<Profile>) : {}
    cache = {
      ...EMPTY,
      ...p,
      stats: { ...EMPTY.stats, ...(p.stats ?? {}) },
      ghosts: p.ghosts ?? {},
      personalBests: p.personalBests ?? {},
      daily: p.daily ?? EMPTY.daily,
      outfits: p.outfits ?? {},
    }
  } catch {
    cache = { ...EMPTY }
  }
  return cache
}

export function saveProfile(patch: Partial<Profile>) {
  cache = { ...loadProfile(), ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify(cache))
  } catch {
    // Quota: keep personal bests / stats, drop ghost sample payloads.
    try {
      const stripped: Profile = {
        ...cache,
        ghosts: Object.fromEntries(
          Object.entries(cache.ghosts).map(([k, g]) => [k, { ...g, samples: [] as GhostSample[] }]),
        ),
      }
      cache = stripped
      localStorage.setItem(KEY, JSON.stringify(stripped))
    } catch {
      // storage blocked: keep in-memory for this session
    }
  }
}

export function ghostKey(mapId: string, length: RaceLength, track: TrackLevel = 'normal') {
  // a ghost only replays on the generator that built its track; older ghosts ran a different layout
  return `${mapId}:${length}:${track}:${GEN_VERSION}`
}

export function bestKey(mapId: string, length: RaceLength, track: TrackLevel = 'normal') {
  return `${mapId}:${length}:${track}`
}

export function getGhost(mapId: string, length: RaceLength, track: TrackLevel = 'normal'): Ghost | null {
  return loadProfile().ghosts[ghostKey(mapId, length, track)] ?? null
}

export function getPersonalBest(mapId: string, length: RaceLength, track: TrackLevel = 'normal'): PersonalBest | null {
  return loadProfile().personalBests?.[bestKey(mapId, length, track)] ?? null
}

/** Keeps the ghost only if it beats the stored one. Returns true when it is a new best. */
export function offerGhost(g: Ghost): boolean {
  const p = loadProfile()
  const k = ghostKey(g.mapId, g.length, g.track ?? 'normal')
  const old = p.ghosts[k]
  if (old && old.seed === g.seed && old.time <= g.time) return false
  if (old && old.seed !== g.seed && old.time <= g.time) return false
  saveProfile({ ghosts: { ...p.ghosts, [k]: g } })
  return true
}

/** Records a lightweight personal best for Leaderboards (no sample payload). */
export function offerPersonalBest(pb: PersonalBest): boolean {
  const p = loadProfile()
  const k = bestKey(pb.mapId, pb.length, pb.track)
  const old = p.personalBests?.[k]
  if (old && old.time <= pb.time) return false
  saveProfile({ personalBests: { ...(p.personalBests ?? {}), [k]: pb } })
  return true
}

export function today() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** The same track for everyone on the same day. */
export function dailySeed(date = today()) {
  let h = 2166136261
  for (let i = 0; i < date.length; i++) h = Math.imul(h ^ date.charCodeAt(i), 16777619)
  return h >>> 0
}

export const DAILY_MAPS = ['the-crossing', 'split-passage', 'broken-grounds', 'final-stretch', 'first-run'] as const

export function dailyMap(date = today()) {
  return DAILY_MAPS[dailySeed(date) % DAILY_MAPS.length]
}

// ---------- daily challenge -----------------------------------------------------

export type ChallengeResult = { finished: boolean; position: number; deaths: number; perfects: number; field: number }
export type Challenge = { id: string; text: string; test: (r: ChallengeResult) => boolean }

export const CHALLENGES: Challenge[] = [
  { id: 'clean', text: 'Finish without a single wipeout', test: (r) => r.finished && r.deaths === 0 },
  { id: 'perfect', text: 'Land 6 perfect flips', test: (r) => r.perfects >= 6 },
  { id: 'podium', text: 'Finish in the top 3', test: (r) => r.finished && r.position <= 3 },
  { id: 'win', text: 'Win the daily run', test: (r) => r.finished && r.position === 1 },
  { id: 'flawless', text: 'Finish with 3 perfect flips and no wipeouts', test: (r) => r.finished && r.deaths === 0 && r.perfects >= 3 },
]

/** Today's challenge: the same for everyone on the same day. */
export function dailyChallenge(date = today()): Challenge {
  return CHALLENGES[(dailySeed(date) >>> 3) % CHALLENGES.length]
}

// ---------- outfits ----------------------------------------------------------------

export type Outfit = {
  id: string
  name: string
  filter: string
  unlock: string
  unlocked: (s: Profile['stats']) => boolean
  /** how far along the unlock you are: [have, need] */
  progress?: (s: Profile['stats']) => [number, number]
}

/** Colour variants every runner can wear, earned by playing. Purely cosmetic. */
export const OUTFITS: Outfit[] = [
  { id: 'classic', name: 'Classic', filter: '', unlock: 'Always yours', unlocked: () => true },
  { id: 'shadow', name: 'Shadow', filter: 'brightness(0.62) saturate(0.7) contrast(1.15)', unlock: 'Run 10 races', unlocked: (s) => s.races >= 10, progress: (s) => [s.races, 10] },
  { id: 'neon', name: 'Neon', filter: 'saturate(2) brightness(1.12) hue-rotate(28deg)', unlock: 'Land 50 perfect flips', unlocked: (s) => s.perfects >= 50, progress: (s) => [s.perfects, 50] },
  { id: 'gold', name: 'Gold', filter: 'sepia(1) saturate(3.2) hue-rotate(-12deg) brightness(1.05)', unlock: 'Win 5 races', unlocked: (s) => s.wins >= 5, progress: (s) => [s.wins, 5] },
  { id: 'ruby', name: 'Ruby', filter: 'hue-rotate(-40deg) saturate(1.8) brightness(0.95)', unlock: 'Finish on the podium 10 times', unlocked: (s) => s.podiums >= 10, progress: (s) => [s.podiums, 10] },
  { id: 'prism', name: 'Prism', filter: 'hue-rotate(180deg) saturate(1.4)', unlock: 'Finish an Insane track', unlocked: (s) => s.insane >= 1, progress: (s) => [s.insane, 1] },
  { id: 'champion', name: 'Champion', filter: 'grayscale(1) brightness(1.35) contrast(1.2)', unlock: 'Win a points cup', unlocked: (s) => s.cupWins >= 1, progress: (s) => [s.cupWins, 1] },
]

export function outfitFor(charId: string): Outfit {
  const p = loadProfile()
  const o = OUTFITS.find((x) => x.id === p.outfits[charId])
  return o && o.unlocked(p.stats) ? o : OUTFITS[0]
}

/**
 * Ghosts recorded on an older track builder no longer match any track. Drops them
 * and says so once. Returns how many were cleared (0 when there was nothing to say).
 */
export function clearStaleGhosts(): number {
  const p = loadProfile()
  const stale = Object.keys(p.ghosts).filter((k) => !k.endsWith(`:${GEN_VERSION}`))
  if (!stale.length) return 0
  const ghosts = { ...p.ghosts }
  for (const k of stale) delete ghosts[k]
  saveProfile({ ghosts })
  return stale.length
}

export function markSeen(id: string) {
  const p = loadProfile()
  if (!p.seen?.includes(id)) saveProfile({ seen: [...(p.seen ?? []), id] })
}

export function msToNextDay() {
  const d = new Date()
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)
  return next.getTime() - d.getTime()
}
