import { RACE_MAPS } from './data'
import type { Standing } from './race'
import { createRng } from './rng'

/** A points cup: four maps in a row, points for each place, a bonus for a clean run. */
export const CUP_RACES = 4

export type CupRow = { id: string; name: string; charId: string; isPlayer: boolean; points: number; gained: number }

export type Cup = {
  seed: number
  maps: string[]
  /** races finished so far */
  round: number
  table: CupRow[]
}

export function newCup(seed: number): Cup {
  const rng = createRng(seed)
  const pool = RACE_MAPS.map((m) => m.id).sort(() => rng.next() - 0.5)
  return { seed, maps: pool.slice(0, CUP_RACES), round: 0, table: [] }
}

/** Adds one race's points: the place table, plus 1 for finishing with no wipeouts. */
export function scoreCupRace(cup: Cup, standings: Standing[]): Cup {
  const table = new Map(cup.table.map((r) => [r.id, { ...r, gained: 0 }]))
  for (const s of standings) {
    const bonus = s.finished && s.deaths === 0 ? 1 : 0
    const gained = s.points + bonus
    const row = table.get(s.id) ?? { id: s.id, name: s.name, charId: s.charId, isPlayer: s.isPlayer, points: 0, gained: 0 }
    row.points += gained
    row.gained = gained
    table.set(s.id, row)
  }
  const sorted = [...table.values()].sort((a, b) => b.points - a.points || (a.isPlayer ? -1 : 1))
  return { ...cup, round: cup.round + 1, table: sorted }
}

export function cupOver(cup: Cup) {
  return cup.round >= CUP_RACES
}
