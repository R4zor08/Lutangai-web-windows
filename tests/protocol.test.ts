import { describe, expect, it } from 'vitest'

import { CHUNK_W } from '../src/shared/game/constants'
import {
  authoritativeOrder,
  clockOffset,
  INPUT_MAX_PER_SEC,
  INPUT_STRIKE_LIMIT,
  INPUT_TICK_LAG,
  INPUT_TICK_LEAD,
  InputGuard,
  isRacerAuthState,
  MIN_KNOCK_GAP,
  parseMsg,
  PROTOCOL_VERSION,
  qualityForPing,
  racePhase,
  raceRules,
  Referee,
  type InputMsg,
  type RacerAuthState,
  type RoomSettings,
} from '../src/shared/net/protocol'

const baseSettings: RoomSettings = {
  mode: 'solo',
  mapId: 'the-crossing',
  length: 'standard',
  bots: 2,
  difficulty: 'normal',
  track: 'normal',
  skills: true,
  style: 'arcade',
}

describe('Multiplayer Protocol & Referee', () => {
  it('validates and rejects wire messages strictly via parseMsg', () => {
    expect(parseMsg(null)).toBeNull()
    expect(parseMsg({ type: 'unknown' })).toBeNull()
    expect(parseMsg({ type: 'hello', name: 'Ryan', charId: 'ember', v: 2 })).not.toBeNull()

    // Reject NaN/Infinity or invalid bot prefix
    expect(
      parseMsg({
        type: 'state',
        seed: 1,
        id: 'guest-1',
        s: { x: Number.NaN, y: 200, g: 1, grounded: true, dead: false, finished: false, finishTime: null, eliminated: false, eliminatedAt: null, bestX: 100, switches: 1, deaths: 0 },
      }),
    ).toBeNull()
    expect(
      parseMsg({
        type: 'state',
        seed: 1,
        id: 'host',
        s: { x: 100, y: 200, g: 1, grounded: true, dead: false, finished: false, finishTime: null, eliminated: false, eliminatedAt: null, bestX: 100, switches: 1, deaths: 0 },
        bots: {
          'fake-0': { x: 100, y: 200, g: 1, grounded: true, dead: false, finished: false, finishTime: null, eliminated: false, eliminatedAt: null, bestX: 100, switches: 1, deaths: 0 },
        },
      }),
    ).toBeNull()
  })

  it('computes accurate RaceRules for Arcade, Classic Gravity, and Endless', () => {
    const arcade = raceRules(baseSettings)
    const gravity = raceRules({ ...baseSettings, style: 'gravity' })
    expect(gravity.skills).toBe(false)
    expect(arcade.maxSpeed).toBeCloseTo(gravity.maxSpeed * 1.6, 5)
    expect(arcade.finishX).toBe(25 * CHUNK_W + 224)
    expect(gravity.minFinishTime).toBeGreaterThan(arcade.minFinishTime)

    const endlessNormal = raceRules({ ...baseSettings, mode: 'endless', track: 'normal' })
    const endlessInsane = raceRules({ ...baseSettings, mode: 'endless', track: 'insane' })
    expect(endlessNormal.finishX).toBeNull()
    expect(endlessInsane.maxSpeed).toBeGreaterThan(endlessNormal.maxSpeed)
  })

  it('enforces fairness checks and allows multi-target Quake bursts without spam false-positives', () => {
    const rules = raceRules(baseSettings)
    const ref = new Referee(rules)
    const valid = { x: 80, y: 278, g: 1 as const, grounded: true, dead: false, finished: false, finishTime: null, eliminated: false, eliminatedAt: null, bestX: 80, switches: 0, deaths: 0 }

    expect(ref.check('g1', valid, 0.2)).toEqual({ ok: true })
    // Too fast
    expect(ref.check('g1', { ...valid, x: 5000, bestX: 5000 }, 0.5).ok).toBe(false)
    expect(ref.strikes('g1')).toBe(1)

    // Backwards bestX rejected
    expect(ref.check('g1', { ...valid, x: 75, bestX: 75 }, 0.6).ok).toBe(false)

    // Quake multi-target burst within 0.2s accepted; subsequent cast before MIN_KNOCK_GAP rejected
    expect(ref.checkKnock('g1', 3.0, 'quake')).toEqual({ ok: true })
    expect(ref.checkKnock('g1', 3.05, 'quake')).toEqual({ ok: true })
    expect(ref.checkKnock('g1', 3.5, 'uppercut').ok).toBe(false)
    expect(ref.checkKnock('g1', 3.0 + MIN_KNOCK_GAP + 0.05, 'uppercut')).toEqual({ ok: true })
  })

  it('computes authoritativeOrder, clockOffset, and synchronized racePhase', () => {
    const base = { x: 100, y: 200, g: 1 as const, grounded: true, dead: false, finished: false, finishTime: null, eliminated: false, eliminatedAt: null, bestX: 100, switches: 0, deaths: 0 }
    const order = authoritativeOrder([
      { id: 'c', s: { ...base, bestX: 900, eliminated: true, eliminatedAt: 12 } },
      { id: 'b', s: { ...base, bestX: 16224, finished: true, finishTime: 51.2 } },
      { id: 'a', s: { ...base, bestX: 16224, finished: true, finishTime: 49.8 } },
      { id: 'd', s: { ...base, bestX: 4000 } },
    ])
    expect(order).toEqual(['a', 'b', 'd', 'c'])

    const clk = clockOffset([
      { t0: 1000, host: 2050, t1: 1100 }, // rtt 100
      { t0: 1200, host: 2210, t1: 1220 }, // rtt 20 -> host+10 - 1220 = 1000
    ])
    expect(clk).toEqual({ offset: 1000, rtt: 20 })

    const phase = racePhase(10_000 + 5_350, 10_000, 2.6)
    expect(phase.lights).toBe(4)
    expect(phase.raceTime).toBeCloseTo(0.05, 5)
  })
})

const authState = (over: Partial<RacerAuthState> = {}): RacerAuthState => ({
  id: 'g1',
  x: 120,
  y: 278,
  vy: 0,
  g: 1,
  grounded: true,
  airSwitch: true,
  blocked: false,
  blockedTime: 0,
  zoneX: 0,
  dead: false,
  cause: '',
  respawnTimer: 0,
  protect: 0,
  finished: false,
  finishTime: null,
  eliminated: false,
  eliminatedAt: null,
  bestX: 120,
  lastCheckpoint: 0,
  lastDeathCp: -1,
  cpDeaths: 0,
  switches: 0,
  deaths: 0,
  perfects: 0,
  boost: 0,
  meter: 0.5,
  sprint: 0,
  overdrive: false,
  stumble: 0,
  padX: 0,
  orbX: 0,
  skill: null,
  knock: 0,
  emote: -1,
  emoteN: 0,
  ...over,
})

const input = (over: Partial<InputMsg> = {}): InputMsg => ({ type: 'input', seed: 1, seq: 1, tick: 100, action: 'switch', ...over })

describe('Protocol v3: input / snapshot / host-closed', () => {
  it('is protocol version 3', () => {
    expect(PROTOCOL_VERSION).toBe(3)
  })

  it('accepts well-formed inputs and rejects malformed ones', () => {
    expect(parseMsg(input())).not.toBeNull()
    expect(parseMsg(input({ action: 'emote', emote: 2 }))).not.toBeNull()
    expect(parseMsg(input({ action: 'emote' }))).toBeNull() // emote needs an index
    expect(parseMsg(input({ action: 'emote', emote: 9 }))).toBeNull()
    expect(parseMsg(input({ emote: 1 }))).toBeNull() // only emotes carry an index
    expect(parseMsg(input({ seq: 0 }))).toBeNull()
    expect(parseMsg(input({ seq: 1.5 }))).toBeNull()
    expect(parseMsg(input({ tick: -1 }))).toBeNull()
    expect(parseMsg(input({ tick: Number.NaN }))).toBeNull()
    expect(parseMsg({ ...input(), action: 'teleport' })).toBeNull()
  })

  it('validates snapshots strictly', () => {
    const snap = { type: 'snapshot', seed: 5, tick: 60, ack: { g1: 3 }, chaseX: 0, nextKnock: 20, over: false, racers: [authState()] }
    expect(parseMsg(snap)).not.toBeNull()
    expect(parseMsg({ ...snap, racers: [] })).toBeNull()
    expect(parseMsg({ ...snap, racers: Array.from({ length: 9 }, (_, i) => authState({ id: `bot-${i}` })) })).toBeNull()
    expect(parseMsg({ ...snap, racers: [authState({ x: Number.POSITIVE_INFINITY })] })).toBeNull()
    expect(parseMsg({ ...snap, racers: [authState({ meter: 4 })] })).toBeNull()
    expect(parseMsg({ ...snap, ack: { g1: -1 } })).toBeNull()
    expect(parseMsg({ ...snap, tick: 1.2 })).toBeNull()
    expect(parseMsg({ ...snap, events: [{ type: 'knockout', id: 'g1' }] })).not.toBeNull()
    expect(parseMsg({ ...snap, events: [{ type: 'explode', id: 'g1' }] })).toBeNull()
    expect(parseMsg({ ...snap, events: Array.from({ length: 33 }, () => ({ type: 'knockout', id: 'g1' })) })).toBeNull()
    expect(isRacerAuthState(authState())).toBe(true)
    expect(isRacerAuthState(authState({ g: 0 as unknown as 1 }))).toBe(false)
    expect(isRacerAuthState(null)).toBe(false)
  })

  it('accepts host-closed with an optional bounded reason', () => {
    expect(parseMsg({ type: 'host-closed' })).not.toBeNull()
    expect(parseMsg({ type: 'host-closed', reason: 'Host left the room' })).not.toBeNull()
    expect(parseMsg({ type: 'host-closed', reason: 'x'.repeat(500) })).toBeNull()
    expect(parseMsg({ type: 'ping', t0: 1, rtt: 42 })).not.toBeNull()
    expect(parseMsg({ type: 'ping', t0: 1, rtt: -5 })).toBeNull()
  })

  it('classifies connection quality from ping', () => {
    expect(qualityForPing(null)).toBeNull()
    expect(qualityForPing(undefined)).toBeNull()
    expect(qualityForPing(Number.NaN)).toBeNull()
    expect(qualityForPing(25)).toBe('good')
    expect(qualityForPing(60)).toBe('good')
    expect(qualityForPing(61)).toBe('fair')
    expect(qualityForPing(140)).toBe('fair')
    expect(qualityForPing(141)).toBe('poor')
  })
})

describe('InputGuard', () => {
  it('enforces monotonic sequences per guest', () => {
    const g = new InputGuard()
    expect(g.accept('a', input({ seq: 1 }), 100, 0)).toEqual({ ok: true })
    expect(g.accept('a', input({ seq: 2 }), 100, 10)).toEqual({ ok: true })
    expect(g.accept('a', input({ seq: 2 }), 100, 20).ok).toBe(false)
    expect(g.accept('a', input({ seq: 1 }), 100, 30).ok).toBe(false)
    expect(g.lastSeq('a')).toBe(2)
    expect(g.accept('b', input({ seq: 1 }), 100, 40)).toEqual({ ok: true }) // independent per guest
    expect(g.strikes('a')).toBe(2)
    expect(g.strikes('b')).toBe(0)
  })

  it('enforces the tick window around the host simulation tick', () => {
    const g = new InputGuard()
    expect(g.accept('a', input({ seq: 1, tick: 100 + INPUT_TICK_LEAD }), 100, 0).ok).toBe(true)
    expect(g.accept('a', input({ seq: 2, tick: 100 + INPUT_TICK_LEAD + 1 }), 100, 0).ok).toBe(false)
    expect(g.accept('a', input({ seq: 3, tick: 100 - INPUT_TICK_LAG }), 100, 0).ok).toBe(true)
    expect(g.accept('a', input({ seq: 4, tick: 100 - INPUT_TICK_LAG - 1 }), 100, 0).ok).toBe(false)
    expect(g.strikes('a')).toBe(2)
  })

  it('rate-limits floods and recovers after the window passes', () => {
    const g = new InputGuard()
    let accepted = 0
    for (let i = 1; i <= INPUT_MAX_PER_SEC + 10; i++) {
      if (g.accept('a', input({ seq: i }), 100, 500).ok) accepted++
    }
    expect(accepted).toBe(INPUT_MAX_PER_SEC)
    expect(g.strikes('a')).toBe(10)
    expect(g.accept('a', input({ seq: 500 }), 100, 2000).ok).toBe(true)
  })

  it('exposes a strike limit for abusive peers and can reset', () => {
    const g = new InputGuard()
    for (let i = 0; i < INPUT_STRIKE_LIMIT; i++) g.accept('a', input({ seq: 1 }), 100, 0)
    expect(g.strikes('a')).toBeGreaterThanOrEqual(INPUT_STRIKE_LIMIT - 1)
    g.reset()
    expect(g.strikes('a')).toBe(0)
    expect(g.lastSeq('a')).toBe(0)
  })
})
