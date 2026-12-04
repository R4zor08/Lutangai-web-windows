import { DT } from './constants'
import { AI_PROFILES, type AIProfile, type Difficulty } from './data'
import { geoAt, speedAt, type Level } from './level'
import { canSwitch, cloneBody, doSwitch, stepBody, type Body } from './physics'
import { createRng, type Rng } from './rng'

export type AIState =
  | 'Ready'
  | 'Running'
  | 'Detecting'
  | 'Evaluating'
  | 'Switching'
  | 'Falling'
  | 'Recovering'
  | 'Eliminated'
  | 'Respawning'
  | 'Finished'

export type Brain = {
  profile: AIProfile
  rng: Rng
  state: AIState
  thinkTimer: number
  pendingAt: number | null
  /** the difficulty's own profile; `profile` may be lifted while stuck */
  base: AIProfile
  /** respawns in a row at the same checkpoint */
  stuck: number
  /** skipped its last think because the step's look-ahead budget was spent: goes first next time */
  deferred: boolean
  /** the pending switch is one of the deliberate human slips: it is not re-checked */
  wanted?: boolean
}

/** Shared look-ahead budget for one race step, in simulated physics steps. */
export type ThinkBudget = { left: number }

export function createBrain(difficulty: Difficulty, seed: number): Brain {
  const rng = createRng(seed)
  const profile = AI_PROFILES[difficulty]
  // bots start their think cycles out of phase, so a full grid never plans on the same frame
  return { profile, base: profile, stuck: 0, rng, state: 'Ready', thinkTimer: rng.next() * profile.think, pendingAt: null, deferred: false }
}

/** Physics steps the last rollout tree cost, for the budget. */
let cost = 0

/**
 * Simulates a body forward with the real physics. Returns seconds survived;
 * a full survival returns horizon + 1. With depth > 0 it also tries a later
 * switch at sampled moments and keeps the best outcome.
 */
export function rollout(level: Level, b0: Body, t0: number, horizon: number, depth: number, samples: number, mult = 1): number {
  const b = cloneBody(b0)
  const steps = Math.max(1, Math.floor(horizon / DT))
  const every = Math.max(2, Math.floor(steps / (samples + 1)))
  const snaps: { b: Body; k: number }[] = []
  let k = 0
  for (; k < steps; k++) {
    if (depth > 0 && k > 0 && k % every === 0 && canSwitch(b)) snaps.push({ b: cloneBody(b), k })
    // the same speed the race will move this body at, sprint and boosts included
    stepBody(b, geoAt(level, b.x), t0 + k * DT, speedAt(level, b.x) * mult)
    cost++
    if (b.dead || b.blocked) break
  }
  if (!b.dead && !b.blocked) return horizon + 1
  let best = k * DT + (b.blocked && !b.dead ? 0.12 : 0)
  for (const s of snaps) {
    const sw = cloneBody(s.b)
    doSwitch(sw)
    const rest = horizon - s.k * DT
    const sub = rollout(level, sw, t0 + s.k * DT, rest, depth - 1, samples, mult)
    const total = sub >= rest + 1 ? horizon + 1 : s.k * DT + sub
    if (total > best) best = total
    if (best >= horizon + 1) break
  }
  return best
}

/**
 * Returns true when the AI switches gravity this step.
 * `mult` is the runner's current speed multiplier (sprint, boost, stumble), so the look-ahead
 * sees the track at the speed the runner will actually cross it. `budget` caps the look-ahead
 * work every bot together may do in one step.
 */
export function updateBrain(brain: Brain, body: Body, level: Level, t: number, mult = 1, budget?: ThinkBudget): boolean {
  const p = brain.profile
  if (body.dead) {
    brain.state = 'Recovering'
    brain.pendingAt = null
    return false
  }
  if (brain.pendingAt !== null && t >= brain.pendingAt) {
    brain.pendingAt = null
    if (canSwitch(body)) {
      // a careful runner looks once more before committing: the plan was made a reaction
      // ago, and a stale mid-air switch with nothing left to fix it is how bots die
      if (!brain.wanted && brain.rng.chance(p.confirm) && !stillWorthIt(brain, body, level, t, mult)) {
        brain.state = body.grounded ? 'Running' : 'Falling'
        brain.thinkTimer = 0
        if (budget) budget.left -= cost
        return false
      }
      brain.wanted = false
      doSwitch(body)
      brain.state = 'Switching'
      return true
    }
  }
  brain.thinkTimer -= DT
  if (brain.thinkTimer > 0 || brain.pendingAt !== null) return false
  // out of budget this step: think again on the next one, ahead of the queue
  if (budget && budget.left <= 0 && !brain.deferred) {
    brain.deferred = true
    brain.thinkTimer = 0
    return false
  }
  brain.deferred = false
  brain.thinkTimer = p.think * (0.8 + brain.rng.next() * 0.4)
  brain.state = body.grounded ? 'Detecting' : 'Falling'
  if (!canSwitch(body)) return false
  cost = 0
  const decision = decide(brain, body, level, t, mult)
  if (budget) budget.left -= cost
  return decision
}

/**
 * The re-check when a planned switch falls due: switch now only if it survives at least as
 * long as not switching. Same search as the plan, so the two never disagree on a still track.
 */
function stillWorthIt(brain: Brain, body: Body, level: Level, t: number, mult: number): boolean {
  const p = brain.profile
  const horizon = p.horizon * Math.min(1.25, Math.max(1, mult))
  cost = 0
  const flipped = cloneBody(body)
  doSwitch(flipped)
  const depth = p.depth
  const flip = rollout(level, flipped, t, horizon, depth, p.samples, mult)
  if (flip >= horizon + 1) return true
  const stay = rollout(level, body, t, horizon, depth, p.samples, mult)
  return flip >= stay
}

/** One look-ahead decision. Never switches here; it schedules a switch after the reaction delay. */
function decide(brain: Brain, body: Body, level: Level, t: number, mult: number): boolean {
  const p = brain.profile
  // a longer look ahead while running faster than the track, so a sprint does not outrun the plan
  const horizon = p.horizon * Math.min(1.25, Math.max(1, mult))
  const full = horizon + 1
  const passive = rollout(level, body, t, horizon, 0, 0, mult)
  if (passive >= full) {
    brain.state = body.grounded ? 'Running' : 'Falling'
    // human-like slip: an occasional switch nobody asked for
    if (body.grounded && brain.rng.chance(p.wrongPerSec * p.think)) {
      schedule(brain, t)
      brain.wanted = true
    }
    return false
  }
  brain.state = 'Evaluating'
  const flipped = cloneBody(body)
  doSwitch(flipped)
  const flip = rollout(level, flipped, t, horizon, p.depth, p.samples, mult)
  let wantSwitch = flip >= full
  if (!wantSwitch) {
    const stay = p.depth > 0 ? rollout(level, body, t, horizon, p.depth, p.samples, mult) : passive
    wantSwitch = flip > stay
  }
  if (!wantSwitch) return false
  brain.wanted = false
  // a hazard closer than the slowest reaction cannot wait for a hesitation
  // (Hard and Expert only: Easy and Normal keep their human hesitations, so the levels stay apart)
  const urgent = p.miss <= 0.03 && passive < p.reaction[1] * 1.5
  if (!urgent && brain.rng.chance(p.miss)) {
    // hesitation: think again a little later
    brain.thinkTimer += p.reaction[1]
    return false
  }
  schedule(brain, t, level, body.x, urgent)
  return false
}

function schedule(brain: Brain, t: number, level?: Level, x = 0, urgent = false) {
  let [a, b] = brain.profile.reaction
  // endless keeps speeding up: reactions keep pace, so a bot's skill holds as the track climbs
  if (level?.endless) {
    const k = Math.max(0.55, Math.min(1, level.speedBase / speedAt(level, x)))
    a *= k
    b *= k
  }
  if (urgent) b = a + (b - a) * 0.4
  brain.pendingAt = t + a + brain.rng.next() * (b - a)
}
