import { describe, expect, it } from 'vitest'

import { DT } from '../src/shared/game/constants'
import { getMap } from '../src/shared/game/data'
import { createLevel, generateNext, totalChunks } from '../src/shared/game/level'
import { parseMsg, type RacerAuthState, type SnapshotMsg } from '../src/shared/net/protocol'
import { DEFAULT_CONFIG, INTERP_TICKS, Race, type OnlineRunner, type RaceConfig } from '../src/shared/game/race'

const CHARS = ['ember', 'volt', 'moss', 'frost', 'rose', 'sun', 'ink', 'sand']

function lineup(humanCount: number, botCount: number) {
  const humans: OnlineRunner[] = Array.from({ length: humanCount }, (_, i) => ({
    id: i === 0 ? 'h0' : `g${i}`,
    name: `Human ${i}`,
    charId: CHARS[i % CHARS.length],
  }))
  const bots: OnlineRunner[] = Array.from({ length: botCount }, (_, i) => ({
    id: `bot-${i}`,
    name: `Bot ${i}`,
    charId: CHARS[(humanCount + i) % CHARS.length],
  }))
  return { humans, bots }
}

function makeOnlineRace(localId: string, humans: OnlineRunner[], bots: OnlineRunner[], seed = 9001) {
  const cfg: RaceConfig = {
    ...DEFAULT_CONFIG,
    mode: 'online',
    mapId: 'first-run',
    length: 'short',
    aiCount: bots.length,
    online: { localId, isHost: localId === 'h0', humans, bots, startAt: 0 },
  }
  const level = createLevel({ map: getMap(cfg.mapId), seed, lengthScale: 0.5, speedScale: 1, track: cfg.track, tutorial: false })
  const total = totalChunks(level, 0.5)
  while (generateNext(level, total)) {}
  const race = new Race(level, cfg)
  race.running = true
  race.decoupledVisuals = true
  return race
}

function racerOf(race: Race, id: string) {
  const r = race.racers.find((x) => x.id === id)
  if (!r) throw new Error(`no racer ${id}`)
  return r
}

describe('host-authoritative simulation', () => {
  it('simulates eight racers (humans + bots) from guest inputs and acknowledges them', () => {
    const { humans, bots } = lineup(4, 4)
    const host = makeOnlineRace('h0', humans, bots)
    expect(host.racers).toHaveLength(8)
    expect(host.predMode).toBe(false)

    const sent = new Map<string, number>()
    for (let tick = 1; tick <= 360; tick++) {
      if (tick % 45 === 10) {
        for (const g of ['g1', 'g2', 'g3']) {
          const seq = (sent.get(g) ?? 0) + 1
          sent.set(g, seq)
          host.enqueueInput(g, { seq, tick, action: 'switch' })
        }
      }
      host.step()
    }

    const snap = host.exportSnapshot(9001)
    expect(snap.tick).toBe(360)
    expect(snap.racers).toHaveLength(8)
    // every human ack matches what we sent; the host only acks what it applied
    for (const g of ['g1', 'g2', 'g3']) expect(snap.ack[g]).toBe(sent.get(g))
    for (const r of host.racers) expect(r.body.x).toBeGreaterThan(racerOf(host, 'h0').body.x - 5000)
    // guests and bots all actually moved down the track
    for (const id of ['g1', 'g2', 'g3', 'bot-0', 'bot-3']) expect(racerOf(host, id).bestX).toBeGreaterThan(300)
    // humans that switched have switch counters from authoritative application
    for (const g of ['g1', 'g2', 'g3']) expect(racerOf(host, g).switches).toBeGreaterThan(0)

    // The wire form passes strict validation
    const parsed = parseMsg(JSON.parse(JSON.stringify(snap)))
    expect(parsed?.type).toBe('snapshot')
  })

  it('is deterministic: identical input streams yield identical snapshots', () => {
    const { humans, bots } = lineup(3, 4)
    const run = () => {
      const host = makeOnlineRace('h0', humans, bots)
      let seq = 0
      for (let tick = 1; tick <= 400; tick++) {
        if (tick % 33 === 7) host.enqueueInput('g1', { seq: ++seq, tick, action: 'switch' })
        if (tick % 71 === 3) host.enqueueInput('g2', { seq: ++seq, tick, action: 'sprint' })
        if (tick % 97 === 5) host.queuePlayerAction('switch')
        host.step()
      }
      return JSON.stringify(host.exportSnapshot(9001))
    }
    expect(run()).toBe(run())
  })

  it('applies a late input at the next tick and ignores inputs for unknown or remote racers', () => {
    const { humans, bots } = lineup(2, 0)
    const host = makeOnlineRace('h0', humans, bots)
    for (let i = 0; i < 20; i++) host.step()
    const before = racerOf(host, 'g1').switches
    host.enqueueInput('g1', { seq: 1, tick: 2, action: 'switch' }) // already in the past
    host.enqueueInput('nobody', { seq: 1, tick: 2, action: 'switch' })
    host.enqueueInput('h0', { seq: 1, tick: 2, action: 'switch' }) // host player is never driven remotely
    host.step()
    expect(racerOf(host, 'g1').switches).toBe(before + 1)
    expect(host.exportSnapshot(1).ack.g1).toBe(1)
    expect(racerOf(host, 'h0').switches).toBe(0)
  })
})

type Wire<T> = { at: number; payload: T }

/** Lock-step headless host + guest with simulated one-way latency (in ticks). */
function link(opts: { humans: OnlineRunner[]; bots: OnlineRunner[]; upLag: number; downLag: number; snapEvery: number }) {
  const host = makeOnlineRace('h0', opts.humans, opts.bots)
  const guest = makeOnlineRace('g1', opts.humans, opts.bots)
  const up: Wire<{ seq: number; tick: number; action: 'switch' | 'sprint' | 'skill' | 'emote'; emote?: number }>[] = []
  const down: Wire<SnapshotMsg>[] = []
  const hostHist = new Map<number, RacerAuthState>()
  let now = 0

  function stepOnce(guestAction?: 'switch' | 'sprint') {
    if (guestAction) {
      const inp = guest.queuePlayerAction(guestAction)
      if (inp) up.push({ at: now + opts.upLag, payload: inp })
    }
    for (let i = up.length - 1; i >= 0; i--) {
      if (up[i].at <= now) {
        host.enqueueInput('g1', up[i].payload)
        up.splice(i, 1)
      }
    }
    now++
    guest.step()
    host.step()
    hostHist.set(host.tick, host.exportAuthState(racerOf(host, 'g1')))
    if (host.tick % opts.snapEvery === 0) down.push({ at: now + opts.downLag, payload: host.exportSnapshot(9001) })
    for (let i = 0; i < down.length; ) {
      if (down[i].at <= now) {
        guest.applySnapshot(down[i].payload, now * DT * 1000)
        down.splice(i, 1)
      } else i++
    }
  }
  return { host, guest, hostHist, stepOnce }
}

describe('guest prediction and reconciliation', () => {
  it('converges to the host timeline under latency while inputs are in flight', () => {
    const { humans, bots } = lineup(2, 2)
    const { host, guest, hostHist, stepOnce } = link({ humans, bots, upLag: 3, downLag: 3, snapEvery: 2 })
    for (let tick = 1; tick <= 600; tick++) stepOnce(tick % 41 === 5 && tick < 520 ? 'switch' : undefined)

    expect(guest.tick).toBe(host.tick)
    const hostG1 = hostHist.get(guest.tick)!
    const me = guest.player
    expect(me.id).toBe('g1')
    expect(Math.abs(me.body.x - hostG1.x)).toBeLessThan(10)
    expect(me.body.g).toBe(hostG1.g)
    expect(me.deaths).toBe(hostG1.deaths)
    expect(me.switches).toBe(hostG1.switches)
  })

  it('rolls back and replays after a forced divergence without re-emitting local effects', () => {
    const { humans, bots } = lineup(2, 1)
    const { guest, host, hostHist, stepOnce } = link({ humans, bots, upLag: 2, downLag: 2, snapEvery: 2 })
    for (let tick = 1; tick <= 120; tick++) stepOnce()
    // corrupt the predicted position; the next snapshots must pull it back
    guest.player.body.x += 90
    expect(Math.abs(guest.player.body.x - hostHist.get(guest.tick)!.x)).toBeGreaterThan(80)
    const eventsBefore = guest.events.length
    for (let tick = 0; tick < 14; tick++) stepOnce()
    expect(Math.abs(guest.player.body.x - hostHist.get(guest.tick)!.x)).toBeLessThan(5)
    // a rollback is silent: no landing/switch/death sfx events were generated while replaying
    const replayEvents = guest.events.slice(eventsBefore).filter((e) => e.type === 'switch' || e.type === 'land')
    expect(replayEvents.length).toBeLessThanOrEqual(2)
    expect(host.tick).toBe(guest.tick)
    expect(guest.replaying).toBe(false)
  })

  it('keeps an unacknowledged input alive across reconciliation (no snap-back flicker)', () => {
    const { humans, bots } = lineup(2, 0)
    const { guest, hostHist, stepOnce } = link({ humans, bots, upLag: 6, downLag: 1, snapEvery: 1 })
    for (let tick = 1; tick <= 60; tick++) stepOnce()
    stepOnce('switch') // input travels 6 ticks; snapshots meanwhile still show the old gravity
    const flippedG = guest.player.body.g
    for (let i = 0; i < 4; i++) {
      stepOnce()
      expect(guest.player.body.g).toBe(flippedG) // prediction holds until the host catches up
    }
    for (let i = 0; i < 20; i++) stepOnce()
    expect(hostHist.get(guest.tick)!.g).toBe(flippedG)
    expect(guest.player.body.g).toBe(flippedG)
  })
})

describe('remote interpolation', () => {
  it('renders remote racers smoothly between snapshots, monotonic in x', () => {
    const { humans, bots } = lineup(2, 2)
    const host = makeOnlineRace('h0', humans, bots)
    const guest = makeOnlineRace('g1', humans, bots)
    let now = 1000
    const seen: number[] = []
    for (let tick = 1; tick <= 240; tick++) {
      host.step()
      guest.step()
      now += DT * 1000
      if (tick % 3 === 0) guest.applySnapshot(host.exportSnapshot(9001), now)
      guest.interpolateRemotes(now)
      seen.push(racerOf(guest, 'h0').body.x)
    }
    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1] - 0.01)
    // the interpolated copy lags the host by about INTERP_TICKS but never drifts far
    const hostX = racerOf(host, 'h0').body.x
    const gap = hostX - racerOf(guest, 'h0').body.x
    expect(gap).toBeGreaterThanOrEqual(-1)
    expect(gap).toBeLessThan(INTERP_TICKS * 12 * 4)
  })
})
