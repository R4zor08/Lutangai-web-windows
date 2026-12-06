import {
  DT,
  GRAVITY,
  KILL_BOTTOM,
  KILL_TOP,
  MAX_VY,
  RUNNER_H,
  RUNNER_W,
  SWITCH_KICK,
} from './constants'

export type Rect = { x: number; y: number; w: number; h: number }
/** A spike strip. Pop-up spikes have a period: they are out (lethal) for the first `on` of each cycle. */
export type Spike = Rect & { dir: 'up' | 'down'; period?: number; phase?: number; on?: number }

/** Where a pop-up spike is in its cycle, 0..1, and whether it is out. Static spikes are always out. */
export function spikeCycle(s: Spike, t: number): { u: number; out: boolean } {
  if (!s.period) return { u: 0, out: true }
  const u = ((((t + (s.phase ?? 0)) % s.period) + s.period) % s.period) / s.period
  return { u, out: u < (s.on ?? 0.5) }
}
export type Mover = { x: number; w: number; h: number; baseY: number; amp: number; period: number; phase: number }

/** Geometry near a point, as the level hands it to the physics. */
export type Geo = { solids: Rect[]; spikes: Spike[]; movers: Mover[]; zones?: Rect[] }

export type Body = {
  x: number
  y: number
  vy: number
  /** 1 = gravity down (floor), -1 = gravity up (ceiling) */
  g: 1 | -1
  grounded: boolean
  airSwitch: boolean
  blocked: boolean
  blockedTime: number
  dead: boolean
  cause: '' | 'spike' | 'fall' | 'trapped'
  landed: boolean
  /** x of the last flip zone that flipped this body, so each zone flips it once */
  zoneX: number
  /** a flip zone switched it this step */
  zoned: boolean
}

export function makeBody(x: number, y: number, g: 1 | -1 = 1): Body {
  return { x, y, vy: 0, g, grounded: true, airSwitch: true, blocked: false, blockedTime: 0, dead: false, cause: '', landed: false, zoneX: -1, zoned: false }
}

export function cloneBody(b: Body): Body {
  return { ...b }
}

export function moverY(m: Mover, t: number): number {
  return m.baseY + Math.sin(((t + m.phase) / m.period) * Math.PI * 2) * m.amp
}

export function canSwitch(b: Body): boolean {
  return !b.dead && (b.grounded || b.airSwitch)
}

export function doSwitch(b: Body): boolean {
  if (!canSwitch(b)) return false
  if (!b.grounded) b.airSwitch = false
  b.g = b.g === 1 ? -1 : 1
  b.grounded = false
  b.vy = b.g * SWITCH_KICK
  return true
}

const tmp: Rect = { x: 0, y: 0, w: 0, h: 0 }

/**
 * One fixed step of runner physics. Shared by player, AI, AI look-ahead and
 * the level validator, so every racer obeys exactly the same rules.
 */
export function stepBody(b: Body, geo: Geo, t: number, speed: number, ignoreSpikes = false): void {
  if (b.dead) return
  const wasGrounded = b.grounded
  // horizontal
  b.x += speed * DT
  b.blocked = false
  const top = b.y + 0.01
  const bot = b.y + RUNNER_H - 0.01
  for (let i = 0; i < geo.solids.length; i++) {
    const s = geo.solids[i]
    if (b.x + RUNNER_W > s.x && b.x < s.x + s.w && bot > s.y && top < s.y + s.h) {
      b.x = s.x - RUNNER_W
      b.blocked = true
    }
  }
  for (let i = 0; i < geo.movers.length; i++) {
    const m = geo.movers[i]
    const my = moverY(m, t)
    if (b.x + RUNNER_W > m.x && b.x < m.x + m.w && bot > my && top < my + m.h) {
      // only block if we hit the leading edge
      if (b.x + RUNNER_W - speed * DT <= m.x + 0.5) {
        b.x = m.x - RUNNER_W
        b.blocked = true
      }
    }
  }
  b.blockedTime = b.blocked ? b.blockedTime + DT : 0

  // flip zones: gravity switches for you, without using your mid-air switch
  b.zoned = false
  if (geo.zones) {
    for (let i = 0; i < geo.zones.length; i++) {
      const z = geo.zones[i]
      if (z.x !== b.zoneX && b.x + RUNNER_W > z.x && b.x < z.x + z.w) {
        b.zoneX = z.x
        b.g = b.g === 1 ? -1 : 1
        b.grounded = false
        b.vy = b.g * SWITCH_KICK
        b.zoned = true
      }
    }
  }

  // vertical
  b.vy += b.g * GRAVITY * DT
  if (b.vy > MAX_VY) b.vy = MAX_VY
  if (b.vy < -MAX_VY) b.vy = -MAX_VY
  const prevY = b.y
  b.y += b.vy * DT
  b.grounded = false
  const resolve = (s: Rect) => {
    if (!(b.x + RUNNER_W > s.x && b.x < s.x + s.w && b.y + RUNNER_H > s.y && b.y < s.y + s.h)) return
    let onTop: boolean
    if (prevY + RUNNER_H <= s.y + 1) onTop = true
    else if (prevY >= s.y + s.h - 1) onTop = false
    else onTop = b.y + RUNNER_H / 2 < s.y + s.h / 2
    if (onTop) {
      b.y = s.y - RUNNER_H
      if (b.g === 1) b.grounded = true
      if (b.vy > 0) b.vy = 0
    } else {
      b.y = s.y + s.h
      if (b.g === -1) b.grounded = true
      if (b.vy < 0) b.vy = 0
    }
  }
  for (let i = 0; i < geo.solids.length; i++) resolve(geo.solids[i])
  for (let i = 0; i < geo.movers.length; i++) {
    const m = geo.movers[i]
    tmp.x = m.x
    tmp.w = m.w
    tmp.h = m.h
    tmp.y = moverY(m, t)
    resolve(tmp)
  }
  // standing still on a surface: confirm contact so grounded does not flicker (including oscillating movers)
  if (!b.grounded) {
    const probe = b.g === 1 ? b.y + RUNNER_H + 0.5 : b.y - 0.5
    for (let i = 0; i < geo.solids.length; i++) {
      const s = geo.solids[i]
      if (b.x + RUNNER_W > s.x && b.x < s.x + s.w && probe > s.y && probe < s.y + s.h) {
        b.grounded = true
        break
      }
    }
    if (!b.grounded && (b.g === 1 ? b.vy >= 0 : b.vy <= 0)) {
      const reach = wasGrounded && !b.zoned ? 3.5 : 0.5
      for (let i = 0; i < geo.movers.length; i++) {
        const m = geo.movers[i]
        if (b.x + RUNNER_W <= m.x || b.x >= m.x + m.w) continue
        const my = moverY(m, t)
        if (b.g === 1) {
          const gap = my - (b.y + RUNNER_H)
          if (gap >= -0.5 && gap <= reach) {
            b.y = my - RUNNER_H
            b.vy = 0
            b.grounded = true
            break
          }
        } else {
          const gap = b.y - (my + m.h)
          if (gap >= -0.5 && gap <= reach) {
            b.y = my + m.h
            b.vy = 0
            b.grounded = true
            break
          }
        }
      }
    }
  }
  b.landed = b.grounded && !wasGrounded
  if (b.grounded) b.airSwitch = true

  // hazards — skipped entirely while invulnerable (respawn protect)
  if (ignoreSpikes) return
  for (let i = 0; i < geo.spikes.length; i++) {
    const s = geo.spikes[i]
    if (s.period && !spikeCycle(s, t).out) continue
    const sx = s.x + 3
    const sw = s.w - 6
    const sy = s.dir === 'up' ? s.y + 4 : s.y
    const sh = s.h - 4
    if (b.x + RUNNER_W - 2 > sx && b.x + 2 < sx + sw && b.y + RUNNER_H - 1 > sy && b.y + 1 < sy + sh) {
      b.dead = true
      b.cause = 'spike'
      return
    }
  }
  if (b.y < KILL_TOP || b.y > KILL_BOTTOM) {
    b.dead = true
    b.cause = 'fall'
    return
  }
}
