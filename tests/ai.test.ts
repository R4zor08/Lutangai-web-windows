import { describe, expect, it } from 'vitest'

import { createBrain, rollout, updateBrain } from '../src/shared/game/ai'
import { FLOOR_Y, RUNNER_H, START_X } from '../src/shared/game/constants'
import { AI_PROFILES, getMap, type Difficulty } from '../src/shared/game/data'
import { createLevel, generateNext, totalChunks } from '../src/shared/game/level'
import { makeBody } from '../src/shared/game/physics'
import { DEFAULT_CONFIG, Race } from '../src/shared/game/race'

describe('Predictive AI Behavior & Opponents', () => {
  it('supports all four AI difficulty profiles with escalating horizon, confirmation, and lower error rates', () => {
    const order: Difficulty[] = ['easy', 'normal', 'hard', 'expert']
    for (let i = 0; i < order.length - 1; i++) {
      const a = AI_PROFILES[order[i]]
      const b = AI_PROFILES[order[i + 1]]
      expect(b.horizon).toBeGreaterThanOrEqual(a.horizon)
      expect(b.confirm).toBeGreaterThanOrEqual(a.confirm)
      expect(b.miss).toBeLessThanOrEqual(a.miss)
      expect(b.wrongPerSec).toBeLessThanOrEqual(a.wrongPerSec)
      expect(b.think).toBeLessThanOrEqual(a.think)
    }
  })

  it('spawns 1 to 7 AI opponents with distinct runners and names', () => {
    for (const aiCount of [1, 2, 3, 4, 5, 6, 7]) {
      const map = getMap('first-run')
      const level = createLevel({ map, seed: 2026 })
      generateNext(level, 10)
      const race = new Race(level, { ...DEFAULT_CONFIG, aiCount, characterId: 'ember' })
      expect(race.racers.length).toBe(1 + aiCount)
      const aiRacers = race.racers.filter((r) => r.ai)
      expect(aiRacers.length).toBe(aiCount)
      for (const ai of aiRacers) {
        expect(ai.brain).not.toBeNull()
        expect(ai.charId).not.toBe('ember')
      }
      expect(new Set(aiRacers.map((a) => a.charId)).size).toBe(aiCount)
    }
  })

  it('uses predictive rollout to survive clean runs and navigate generated obstacles', () => {
    const map = getMap('the-crossing')
    const level = createLevel({ map, seed: 4242 })
    const total = totalChunks(level, 0.5)
    while (generateNext(level, total)) {}

    // Safe start horizon returns horizon + 1
    const safeBody = makeBody(START_X, FLOOR_Y - RUNNER_H, 1)
    expect(rollout(level, safeBody, 0, 0.8, 0, 0, 1)).toBeCloseTo(1.8, 5)

    // Run 30 seconds of a real race with 4 Expert AI bots and verify meaningful progress without stalls
    const race = new Race(level, { ...DEFAULT_CONFIG, mapId: 'the-crossing', length: 'short', difficulty: 'expert', aiCount: 4 })
    race.running = true
    for (let s = 0; s < 60 * 35 && !race.over; s++) race.step()

    const aiRacers = race.racers.filter((r) => r.ai)
    expect(aiRacers.some((r) => r.bestX > 2500)).toBe(true)
    expect(aiRacers.some((r) => r.switches > 0)).toBe(true)
  })

  it('respects shared look-ahead budget deferral and clears queued switches on knock-up', () => {
    const map = getMap('first-run')
    const level = createLevel({ map, seed: 888 })
    while (generateNext(level, 10)) {}

    const brain = createBrain('hard', 12)
    brain.thinkTimer = 0
    const body = makeBody(START_X, FLOOR_Y - RUNNER_H, 1)
    const emptyBudget = { left: 0 }
    updateBrain(brain, body, level, 0.5, 1, emptyBudget)
    expect(brain.deferred).toBe(true)

    // knockUp cancels pending planned switches so AI does not auto-flip unexpectedly on recovery
    const race = new Race(level, { ...DEFAULT_CONFIG, aiCount: 1 })
    race.running = true
    const bot = race.racers[1]
    bot.brain!.pendingAt = race.time + 0.1
    bot.brain!.wanted = true
    expect(race.knockUp(bot, 'Runner', 'uppercut')).toBe(true)
    expect(bot.brain!.pendingAt).toBeNull()
    expect(bot.brain!.wanted).toBe(false)
  })
})
