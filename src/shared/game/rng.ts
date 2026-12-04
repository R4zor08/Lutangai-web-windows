/** Deterministic seeded PRNG (mulberry32). Same seed → same layout on every device. */
export type Rng = {
  next: () => number
  int: (min: number, max: number) => number
  pick: <T>(arr: readonly T[]) => T
  chance: (p: number) => boolean
  range: (min: number, max: number) => number
}

export function createRng(seed: number): Rng {
  let a = seed >>> 0
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    chance: (p) => next() < p,
    range: (min, max) => min + next() * (max - min),
  }
}

export function hashSeed(...parts: (string | number)[]): number {
  let h = 2166136261
  const s = parts.join('|')
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

const LAST_SEED_KEY = 'lutangai.lastSeed'

/** A fresh seed for a new match, never the same as the previous match's. */
export function newMatchSeed(): number {
  let last = 0
  try {
    last = Number(localStorage.getItem(LAST_SEED_KEY) ?? 0)
  } catch {}
  let seed = 0
  do {
    const buf = new Uint32Array(1)
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(buf)
    else buf[0] = Math.floor(Math.random() * 4294967295)
    seed = buf[0] || 1
  } while (seed === last)
  try {
    localStorage.setItem(LAST_SEED_KEY, String(seed))
  } catch {}
  return seed
}
