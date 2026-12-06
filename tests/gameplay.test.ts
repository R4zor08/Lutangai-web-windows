import { describe, expect, it } from 'vitest'

import { CEIL_Y, DT, FLOOR_Y, KILL_BOTTOM, KILL_TOP, RUNNER_H, RUNNER_W, START_X, TRAP_TIME } from '../src/shared/game/constants'
import { cupOver, CUP_RACES, newCup, scoreCupRace } from '../src/shared/game/cup'
import { getMap } from '../src/shared/game/data'
import { createLevel, generateNext, totalChunks } from '../src/shared/game/level'
import { canSwitch, doSwitch, makeBody, moverY, spikeCycle, stepBody, type Geo, type Mover } from '../src/shared/game/physics'
import { DEFAULT_CONFIG, KNOCK_EVERY, LIVES, Race, SPRINT_COST, type RaceConfig } from '../src/shared/game/race'

function flatGeo(x0 = -200, x1 = 4000): Geo {
  return {
    solids: [
      { x: x0, y: FLOOR_Y, w: x1 - x0, h: 128 },
      { x: x0, y: -64, w: x1 - x0, h: CEIL_Y + 64 },
    ],
    spikes: [],
    movers: [],
    zones: [],
  }
}

function makeRace(patch: Partial<RaceConfig> = {}, seed = 1337, chunksToGen = 0) {
  const cfg: RaceConfig = { ...DEFAULT_CONFIG, ...patch }
  const map = getMap(cfg.mapId)
  const level = createLevel({
    map,
    seed,
    lengthScale: cfg.length === 'short' ? 0.5 : cfg.length === 'long' ? 1.5 : 1,
    speedScale: cfg.mode === 'practice' ? cfg.practiceSpeed : 1,
    track: cfg.track,
    tutorial: cfg.mode === 'tutorial',
  })
  const total = totalChunks(level, cfg.length === 'short' ? 0.5 : cfg.length === 'long' ? 1.5 : 1)
  if (chunksToGen > 0) {
    for (let i = 0; i < chunksToGen; i++) generateNext(level, total)
  } else {
    while (generateNext(level, total)) {}
  }
  const race = new Race(level, cfg)
  race.running = true
  return { race, level }
}

describe('Core Physics & Gravity Mechanics', () => {
  it('runs automatically along the floor and switches between floor and ceiling', () => {
    const geo = flatGeo()
    const b = makeBody(START_X, FLOOR_Y - RUNNER_H, 1)
    stepBody(b, geo, 0, 150)
    expect(b.x).toBeCloseTo(START_X + 150 * DT, 5)
    expect(b.grounded).toBe(true)

    expect(canSwitch(b)).toBe(true)
    expect(doSwitch(b)).toBe(true)
    expect(b.g).toBe(-1)
    expect(b.grounded).toBe(false)

    // Mid-air switch works once, then locks until landing
    expect(canSwitch(b)).toBe(true)
    expect(doSwitch(b)).toBe(true)
    expect(b.g).toBe(1)
    expect(b.airSwitch).toBe(false)
    expect(canSwitch(b)).toBe(false)

    for (let i = 0; i < 120 && !b.grounded; i++) stepBody(b, geo, i * DT, 150)
    expect(b.grounded).toBe(true)
    expect(b.y).toBe(FLOOR_Y - RUNNER_H)
    expect(b.airSwitch).toBe(true)

    // Flip all the way to the ceiling
    doSwitch(b)
    for (let i = 0; i < 120 && !b.grounded; i++) stepBody(b, geo, i * DT, 150)
    expect(b.grounded).toBe(true)
    expect(b.g).toBe(-1)
    expect(b.y).toBe(CEIL_Y)
  })

  it('keeps grounded stability across oscillating moving platforms without flickering', () => {
    const mover: Mover = { x: 80, w: 200, h: 20, baseY: 180, amp: 50, period: 1.5, phase: 0 }
    const geo: Geo = { solids: [], spikes: [], movers: [mover], zones: [] }
    const b = makeBody(85, moverY(mover, 0) - RUNNER_H, 1)

    let lostGround = false
    for (let i = 1; i <= 70; i++) {
      stepBody(b, geo, i * DT, 150)
      if (!b.grounded) lostGround = true
    }
    expect(lostGround).toBe(false)
    expect(b.dead).toBe(false)
  })

  it('detects solid blocking, static spikes, active vs retracted pop-up spikes, flip zones, and falls', () => {
    // Wall blocking
    const wallGeo = flatGeo()
    wallGeo.solids.push({ x: 140, y: FLOOR_Y - 64, w: 32, h: 64 })
    const bw = makeBody(START_X, FLOOR_Y - RUNNER_H, 1)
    for (let i = 0; i < 180; i++) stepBody(bw, wallGeo, i * DT, 150)
    expect(bw.blocked).toBe(true)
    expect(bw.blockedTime).toBeGreaterThan(TRAP_TIME)

    // Static spikes
    const spikeGeo = flatGeo()
    spikeGeo.spikes.push({ x: 140, y: FLOOR_Y - 12, w: 32, h: 12, dir: 'up' })
    const bs = makeBody(START_X, FLOOR_Y - RUNNER_H, 1)
    for (let i = 0; i < 60 && !bs.dead; i++) stepBody(bs, spikeGeo, i * DT, 150)
    expect(bs.dead).toBe(true)
    expect(bs.cause).toBe('spike')

    // Pop-up spikes: lethal when out (t in [0, 0.5)), safe when retracted (t in [0.5, 1))
    const popGeo = flatGeo()
    popGeo.spikes.push({ x: 80, y: FLOOR_Y - 12, w: 64, h: 12, dir: 'up', period: 2, phase: 0, on: 0.5 })
    expect(spikeCycle(popGeo.spikes[0], 0.2).out).toBe(true)
    expect(spikeCycle(popGeo.spikes[0], 1.2).out).toBe(false)
    const bpSafe = makeBody(80, FLOOR_Y - RUNNER_H, 1)
    stepBody(bpSafe, popGeo, 1.2, 150)
    expect(bpSafe.dead).toBe(false)
    const bpDead = makeBody(80, FLOOR_Y - RUNNER_H, 1)
    stepBody(bpDead, popGeo, 0.2, 150)
    expect(bpDead.dead).toBe(true)

    // Flip zone flips gravity once without spending airSwitch
    const zoneGeo = flatGeo()
    zoneGeo.zones = [{ x: 100, y: CEIL_Y, w: 16, h: FLOOR_Y - CEIL_Y }]
    const bz = makeBody(95, FLOOR_Y - RUNNER_H, 1)
    bz.airSwitch = false
    for (let i = 0; i < 15; i++) stepBody(bz, zoneGeo, i * DT, 150)
    expect(bz.g).toBe(-1)
    expect(bz.zoneX).toBe(100)

    // Out-of-bounds fall death
    const emptyGeo: Geo = { solids: [], spikes: [], movers: [], zones: [] }
    const bfFloor = makeBody(100, KILL_BOTTOM + 2, 1)
    stepBody(bfFloor, emptyGeo, 0, 150)
    expect(bfFloor.dead).toBe(true)
    expect(bfFloor.cause).toBe('fall')

    const bfCeil = makeBody(100, KILL_TOP - 2, -1)
    bfCeil.g = -1
    stepBody(bfCeil, emptyGeo, 0, 150)
    expect(bfCeil.dead).toBe(true)
    expect(bfCeil.cause).toBe('fall')
  })
})

describe('Core Gameplay, Modes, Checkpoints, Classic Gravity & Rankings', () => {
  it('enforces Classic Gravity Race purity (no sprint, boosts, pads, slipstream, bumps, or skills)', () => {
    const { race, level } = makeRace({ style: 'gravity', skills: true, aiCount: 3 }, 1337, 4)
    expect(race.arcade).toBe(false)
    expect(race.skillsOn).toBe(false)

    // Place a pad and orb on chunk 0 and force arcade-like flags to verify speedMult ignores all of them
    level.chunks[0].pads.push({ x: START_X, y: FLOOR_Y, w: 64, g: 1 })
    const p = race.player
    p.meter = 1
    expect(race.sprintPlayer()).toBe(false)
    p.boost = 1
    p.sprint = 1
    p.overdrive = true
    p.slip = true
    p.stumble = 1
    p.knock = 1
    expect(race.speedMult(p)).toBe(1)

    // Stepping does not pick up pads or orbs or trigger slipstream/bumps
    const rival = race.racers[1]
    rival.body.x = p.body.x + 20
    race.step()
    expect(p.slip).toBe(false)
    expect(p.padX).toBe(-1)
  })

  it('tracks pause/resume, checkpoints, 3-life respawning, and finite race finish/ranking', () => {
    const { race } = makeRace({ mode: 'solo', mapId: 'first-run', length: 'short', aiCount: 2, checkpoints: true }, 42, 4)
    const startX = race.player.body.x

    // Pause freezes simulation completely
    race.running = false
    race.step()
    expect(race.time).toBe(0)
    expect(race.player.body.x).toBe(startX)

    // Resume advances simulation
    race.running = true
    for (let i = 0; i < 30; i++) race.step()
    expect(race.time).toBeGreaterThan(0.4)
    expect(race.player.body.x).toBeGreaterThan(startX)

    // 3 lives: survive the first two wipeouts, KO on the third.
    expect(race.livesLeft(race.player)).toBe(LIVES)
    for (let d = 1; d < LIVES; d++) {
      race.player.protect = 0
      race.player.body.y = KILL_BOTTOM + 20
      race.step()
      expect(race.player.deaths).toBe(d)
      expect(race.player.eliminated).toBe(false)
      for (let i = 0; i < 80 && race.player.body.dead; i++) race.step()
      expect(race.player.body.dead).toBe(false)
    }
    race.player.protect = 0
    race.player.body.y = KILL_BOTTOM + 20
    race.step()
    expect(race.player.deaths).toBe(LIVES)
    expect(race.livesLeft(race.player)).toBe(0)
    expect(race.player.eliminated).toBe(true)
  })

  it('eliminates immediately on first wipeout in Endless and Elimination rules, while Practice never eliminates', () => {
    // Endless mode
    const endless = makeRace({ mode: 'endless', mapId: 'endless-run', aiCount: 2 }, 77, 4).race
    expect(endless.respawns).toBe(false)
    expect(endless.livesLeft(endless.player)).toBeNull()
    endless.player.body.y = KILL_BOTTOM + 20
    endless.step()
    expect(endless.player.eliminated).toBe(true)

    // Elimination rules
    const elim = makeRace({ mode: 'solo', rules: 'elimination', aiCount: 2 }, 77, 4).race
    expect(elim.respawns).toBe(false)
    elim.player.body.y = KILL_BOTTOM + 20
    elim.step()
    expect(elim.player.eliminated).toBe(true)

    // Practice mode: infinite respawns
    const practice = makeRace({ mode: 'practice', aiCount: 0 }, 77, 4).race
    expect(practice.respawns).toBe(true)
    expect(practice.limitedLives).toBe(false)
    for (let d = 0; d < 5; d++) {
      practice.player.body.y = KILL_BOTTOM + 20
      practice.step()
      expect(practice.player.eliminated).toBe(false)
      for (let i = 0; i < 80 && practice.player.body.dead; i++) practice.step()
    }
  })

  it('supports Knockout interval cuts, Chase wall elimination, and finish-line ranking', { timeout: 15000 }, () => {
    const ko = makeRace({ mode: 'solo', rules: 'knockout', length: 'short', aiCount: 2 }, 101, 4).race
    ko.racers[0].body.x = 500
    ko.racers[1].body.x = 300
    ko.racers[2].body.x = 120
    ko.time = KNOCK_EVERY - DT / 2
    ko.step()
    expect(ko.racers[2].eliminated).toBe(true)

    const ch = makeRace({ mode: 'solo', rules: 'chase', length: 'short', aiCount: 1 }, 101, 4).race
    ch.time = 3
    ch.chaseX = 200
    ch.racers[1].body.x = 120
    ch.racers[1].lastCheckpoint = 120
    ch.step()
    expect(ch.racers[1].eliminated).toBe(true)

    // Finish line detection and standings order
    const fin = makeRace({ mode: 'solo', mapId: 'first-run', length: 'short', aiCount: 2 }, 101).race
    const fx = fin.level.finishX!
    fin.racers[1].body.x = fx + 1
    fin.step()
    expect(fin.racers[1].finished).toBe(true)
    const t1 = fin.racers[1].finishTime!
    fin.racers[0].body.x = fx + 1
    fin.step()
    expect(fin.racers[0].finished).toBe(true)
    expect(fin.racers[0].finishTime!).toBeGreaterThan(t1)
    const st = fin.standings([10, 8, 6])
    expect(st[0].id).toBe(fin.racers[1].id)
    expect(st[0].position).toBe(1)
    expect(st[1].id).toBe(fin.racers[0].id)
    expect(st[1].position).toBe(2)
  })

  it('handles Arcade perfect-flip closeCall (including movers & popSpikes), sprint, skills, and Cup scoring', () => {
    const { race, level } = makeRace({ mode: 'solo', style: 'arcade', skills: true, aiCount: 2 }, 55, 4)
    // closeCall ignores retracted popSpikes and detects active popSpikes + movers
    level.chunks[0].spikes.push({ x: START_X + RUNNER_W + 4, y: FLOOR_Y - 12, w: 32, h: 12, dir: 'up', period: 2, phase: 0, on: 0.5 })
    race.time = 1.2 // retracted
    expect(race.closeCall(race.player)).toBe(false)
    race.time = 0.2 // out
    expect(race.closeCall(race.player)).toBe(true)

    // Sprint activation & Quake/Uppercut
    race.player.meter = SPRINT_COST
    expect(race.sprintPlayer()).toBe(true)
    expect(race.player.sprint).toBeGreaterThan(0)

    race.racers[1].body.x = race.player.body.x + 80
    race.player.skill = 'uppercut'
    expect(race.castPlayer()).toBe(true)
    expect(race.racers[1].knock).toBeGreaterThan(0)
    expect(race.racers[1].body.grounded).toBe(false)

    // Cup scoring with clean-run bonus
    let cup = newCup(999)
    expect(cup.maps.length).toBe(CUP_RACES)
    for (let i = 0; i < CUP_RACES; i++) {
      cup = scoreCupRace(cup, [
        { id: 'you', name: 'Runner', charId: 'ember', isPlayer: true, isAI: false, position: 1, finished: true, finishTime: 25, eliminated: false, distance: 400, switches: 12, deaths: 0, points: 10 },
        { id: 'ai-0', name: 'Bolt', charId: 'dash', isPlayer: false, isAI: true, position: 2, finished: true, finishTime: 27, eliminated: false, distance: 400, switches: 15, deaths: 1, points: 8 },
      ])
    }
    expect(cupOver(cup)).toBe(true)
    expect(cup.table[0].id).toBe('you')
    expect(cup.table[0].points).toBe(44) // (10 + 1 clean bonus) * 4
    expect(cup.table[1].points).toBe(32)
  })

  it('always names the tutorial rival Bolt across arbitrary seeds', () => {
    for (const seed of [1, 42, 999, 123456]) {
      const { race } = makeRace({ mode: 'tutorial', mapId: 'first-run', aiCount: 1 }, seed, 4)
      const rival = race.racers.find((r) => !r.isPlayer)
      expect(rival?.name).toBe('Bolt')
    }
  })
})

describe('Finish lifecycle — individual finish ≠ race over', () => {
  function forceFinish(race: Race, r: (typeof race.racers)[number]) {
    const finish = race.level.finishX!
    r.body.x = finish - 0.5
    r.body.dead = false
    r.eliminated = false
    for (let i = 0; i < 12; i++) {
      race.step()
      if (r.finished) return
    }
  }

  it('keeps racing after first finish until all done; standings record times', () => {
    const { race } = makeRace({ mode: 'solo', mapId: 'first-run', length: 'short', aiCount: 1 }, 99)
    const ai = race.racers[1]
    const me = race.player
    forceFinish(race, ai)
    expect(ai.finished).toBe(true)
    expect(race.over).toBe(false)
    expect(race.running).toBe(true)

    me.protect = 2
    me.body.x = START_X + 80
    me.body.y = FLOOR_Y - RUNNER_H
    me.body.grounded = true
    const x0 = me.body.x
    for (let i = 0; i < 45; i++) race.step()
    expect(me.body.x).toBeGreaterThan(x0)
    expect(race.over).toBe(false)

    forceFinish(race, me)
    expect(race.over).toBe(true)
    expect(race.finishOrder).toHaveLength(2)
    const st = race.standings()
    expect(st[0].finished).toBe(true)
    expect(st[0].finishTime).not.toBeNull()
    expect(st.find((s) => s.isPlayer)?.position).toBe(2)
  })

  it('player first: rivals keep moving past 4s; stall DNF only when progress freezes', () => {
    const { race } = makeRace({ mode: 'solo', mapId: 'first-run', length: 'short', aiCount: 1 }, 88)
    const ai = race.racers[1]
    ai.body.x = START_X + 40
    forceFinish(race, race.player)
    expect(race.over).toBe(false)
    const ax0 = ai.body.x
    for (let i = 0; i < 60; i++) race.step()
    expect(ai.body.x).toBeGreaterThan(ax0)
    expect(race.over).toBe(false)

    // Progressing past the old 4s cut must not DNF a moving rival.
    ai.brain = null
    ai.body.x = (race.level.finishX ?? 2000) - 1400
    ai.bestX = ai.body.x
    for (let i = 0; i < Math.ceil(5 / DT); i++) race.step()
    // Either still racing or finished cleanly — never a premature DNF stall-end.
    if (!ai.finished) {
      expect(race.over).toBe(false)
      expect(ai.eliminated).toBe(false)
    } else {
      expect(ai.eliminated).toBe(false)
    }

    if (!ai.finished) {
      // Freeze bestX → stall detector closes.
      const stallX = START_X + 12
      for (let i = 0; i < Math.ceil(Race.POST_DONE_STALL_LIMIT / DT) + 10; i++) {
        ai.body.x = stallX
        ai.bestX = stallX
        ai.body.y = FLOOR_Y - RUNNER_H
        ai.body.grounded = true
        ai.body.dead = false
        race.step()
        if (race.over) break
      }
      expect(race.over).toBe(true)
      expect(ai.eliminated || ai.finished).toBe(true)
    }
    expect(race.standings().find((s) => s.isPlayer)?.position).toBe(1)
  })

  it('tournament + tutorial stay open after first finish', () => {
    for (const mode of ['tournament', 'tutorial'] as const) {
      const { race } = makeRace(
        { mode, mapId: 'first-run', length: 'short', aiCount: mode === 'tutorial' ? 1 : 3 },
        55,
      )
      const rival = race.racers.find((r) => !r.isPlayer)!
      forceFinish(race, rival)
      expect(race.over).toBe(false)
      expect(race.running).toBe(true)
    }
  })

  it('3-life KO then rival finish ends with accurate standings', () => {
    const { race } = makeRace({ mode: 'solo', mapId: 'first-run', length: 'short', aiCount: 1 }, 66)
    for (let d = 0; d < 3; d++) {
      race.player.protect = 0
      race.player.body.y = KILL_BOTTOM + 20
      race.player.body.grounded = false
      race.player.body.dead = false
      race.player.eliminated = false
      for (let i = 0; i < 120; i++) {
        race.step()
        if (race.player.eliminated) break
      }
    }
    expect(race.player.eliminated).toBe(true)
    expect(race.over).toBe(false)
    forceFinish(race, race.racers[1])
    expect(race.over).toBe(true)
    const me = race.standings().find((s) => s.isPlayer)!
    expect(me.eliminated).toBe(true)
    expect(race.standings()[0].finished).toBe(true)
  })
})
