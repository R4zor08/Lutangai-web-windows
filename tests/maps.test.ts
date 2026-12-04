import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import { CHUNK_W, FLOOR_Y, START_X } from '../src/shared/game/constants'
import { CHARACTERS, getMap, MAPS, RACE_MAPS, TRACKS, type TrackLevel } from '../src/shared/game/data'
import { createLevel, difficultyCurve, generateNext, geoAt, liveChunks, recycleChunks, totalChunks } from '../src/shared/game/level'
import { DEFAULT_CONFIG, Race } from '../src/shared/game/race'

const ASSETS_DIR = path.resolve(__dirname, '../src/shared/assets')

describe('Official Maps, Assets & Procedural Generation', () => {
  it('verifies all 6 official maps and local character/map assets exist on disk', () => {
    expect(MAPS.map((m) => m.id)).toEqual([
      'first-run',
      'the-crossing',
      'split-passage',
      'broken-grounds',
      'final-stretch',
      'endless-run',
    ])
    for (const file of ['first-run.jpg', 'crossing.jpg', 'split.jpg', 'broken.jpg', 'final.jpg', 'endless.jpg', 'menu.jpg']) {
      const p = path.join(ASSETS_DIR, 'maps', file)
      expect(fs.existsSync(p), `Missing map backdrop ${p}`).toBe(true)
      expect(fs.statSync(p).size).toBeGreaterThan(1000)
    }
    for (const c of CHARACTERS) {
      for (const file of ['atlas.webp', 'portrait.webp']) {
        const p = path.join(ASSETS_DIR, 'characters', c.id, file)
        expect(fs.existsSync(p), `Missing character asset ${p}`).toBe(true)
        expect(fs.statSync(p).size).toBeGreaterThan(500)
      }
    }
  })

  it('produces identical geometry, checkpoints, finishX, and difficultyCurve for identical seeds', { timeout: 60000 }, () => {
    for (const map of MAPS) {
      const a = createLevel({ map, seed: 987654, track: 'normal' })
      const b = createLevel({ map, seed: 987654, track: 'normal' })
      const totalA = map.endless ? 6 : Math.min(6, totalChunks(a))
      const totalB = map.endless ? 6 : Math.min(6, totalChunks(b))
      for (let i = 0; i < totalA; i++) expect(generateNext(a, totalA)).toBe(true)
      for (let i = 0; i < totalB; i++) expect(generateNext(b, totalB)).toBe(true)

      expect(a.finishX).toBe(b.finishX)
      expect(a.checkpoints).toEqual(b.checkpoints)
      expect(a.chunks.length).toBe(b.chunks.length)
      expect(a.chunks.map((c) => ({ k: c.kind, solids: c.solids, spikes: c.spikes, movers: c.movers, zones: c.zones, pads: c.pads, orbs: c.orbs }))).toEqual(
        b.chunks.map((c) => ({ k: c.kind, solids: c.solids, spikes: c.spikes, movers: c.movers, zones: c.zones, pads: c.pads, orbs: c.orbs })),
      )
    }
  })

  it('generates safe starting sections, reachable validated chunks, and accurate difficulty curves across all 5 race maps and tracks', { timeout: 240000 }, () => {
    const tracks: TrackLevel[] = ['easy', 'normal', 'hard', 'insane']

    for (const map of RACE_MAPS) {
      for (const track of tracks) {
        const curve = difficultyCurve(map, track)
        expect(curve.length).toBe(map.chunks - 1)
        expect(curve[0].peak).toBe(false)

        const seeds = track === 'normal' ? [101, 2026] : [101]
        for (const seed of seeds) {
          const level = createLevel({ map, seed, track, lengthScale: 0.5 })
          const total = totalChunks(level, 0.5)
          while (generateNext(level, total)) {}

          expect(level.chunks[0].kind).toBe('start')
          expect(level.chunks[0].spikes.length).toBe(0)
          expect(level.chunks[0].solids.some((s) => s.x <= START_X && s.x + s.w > START_X && s.y === FLOOR_Y)).toBe(true)
          expect(level.finishX).toBe(total * CHUNK_W + 224)
          expect(level.chunks[total].kind).toBe('finish')
          expect(level.chunks[total + 1].kind).toBe('runout')

          // Every generated track chunk is either proved solvable or fell back to safe open ground
          for (const ch of level.chunks) {
            if (ch.kind === 'track') {
              expect(ch.validated).toBe(true)
              // Pads & orbs never overlap popSpikes or flipZones
              for (const pop of ch.spikes.filter((s) => !!s.period)) {
                for (const pad of ch.pads) {
                  const overlap = pad.x < pop.x + pop.w && pad.x + pad.w > pop.x
                  expect(overlap).toBe(false)
                }
                for (const orb of ch.orbs) {
                  const overlap = orb.x >= pop.x && orb.x <= pop.x + pop.w
                  expect(overlap).toBe(false)
                }
              }
              for (const z of ch.zones) {
                for (const pad of ch.pads) {
                  const overlap = pad.x < z.x + z.w && pad.x + pad.w > z.x
                  expect(overlap).toBe(false)
                }
              }
              // Easy track never leaks moving platforms, flipZones, spikeWalls, or popSpikes
              if (track === 'easy') {
                expect(ch.movers.length).toBe(0)
                expect(ch.zones.length).toBe(0)
                expect(ch.spikes.some((s) => !!s.period)).toBe(false)
              }
            }
          }
        }
      }
    }
  })

  it('does not poison geoAt frontier cache before chunk i+1 generates, and recycles Endless chunks safely including online remote checkpoints', { timeout: 30000 }, () => {
    const endless = getMap('endless-run')
    const level = createLevel({ map: endless, seed: 5555, track: 'insane' })
    expect(level.speedMax).toBe(Math.round(290 * TRACKS.insane.speed))

    generateNext(level, 10)
    generateNext(level, 10)
    // Query geoAt at end of chunk 1 BEFORE chunk 2 exists
    const beforeNext = geoAt(level, CHUNK_W + CHUNK_W - 10)
    const solidsBefore = beforeNext.solids.length

    generateNext(level, 10)
    const afterNext = geoAt(level, CHUNK_W + CHUNK_W - 10)
    expect(afterNext.solids.length).toBeGreaterThan(solidsBefore)

    // Generate 25 chunks and check Race.applyRemote advances remote.lastCheckpoint + keepFromX before recycling
    for (let i = 3; i < 25; i++) generateNext(level, 25)
    expect(liveChunks(level)).toBe(25)

    const race = new Race(level, {
      ...DEFAULT_CONFIG,
      mode: 'endless',
      mapId: 'endless-run',
      rules: 'elimination',
      online: {
        localId: 'host',
        isHost: true,
        humans: [
          { id: 'host', name: 'Host', charId: 'ember' },
          { id: 'guest', name: 'Guest', charId: 'dash' },
        ],
        bots: [],
      },
    })
    race.racers[0].body.x = 12200
    race.racers[0].lastCheckpoint = 11500
    // Phase 5: the host simulates every human authoritatively, so the guest runner is placed in the world directly
    race.racers[1].body.x = 12400
    race.racers[1].body.y = FLOOR_Y - 18
    race.racers[1].bestX = 12400
    race.running = true
    race.step()
    expect(race.racers[1].lastCheckpoint).toBeGreaterThan(10000)
    expect(race.keepFromX()).toBeGreaterThan(10000)

    const freed = recycleChunks(level, race.keepFromX())
    expect(freed).toBeGreaterThan(10)
    expect(level.recycledTo).toBe(freed)
    expect(liveChunks(level)).toBe(25 - freed)
    expect(level.checkpoints.every((cp, idx) => idx === 0 || cp >= level.recycledTo * CHUNK_W || cp >= level.checkpoints[0])).toBe(true)
  })
})
