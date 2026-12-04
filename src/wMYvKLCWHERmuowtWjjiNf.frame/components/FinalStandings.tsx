import React from 'react'
import { motion, useReducedMotion } from 'framer-motion'

import type { Standing } from '../../shared/game/race'
import { getCharacter } from '../../shared/game/data'
import { RunnerSprite } from '../../shared/ui/RunnerSprite'
import { EASE, formatRaceTime } from '../../shared/ui/format'


/**
 * The race's final order. The top three stand on a podium, everyone else is a
 * row with a bar for how far off the winner they were, so the closeness of the
 * race reads at a glance.
 */
export function FinalStandings({ standings, endless, title }: { standings: Standing[]; endless: boolean; title: string }) {
  const reduce = useReducedMotion()
  const sorted = [...standings].sort((a, b) => a.position - b.position)
  const podium = sorted.slice(0, Math.min(3, sorted.length))
  const rest = sorted.slice(podium.length)
  const winner = sorted[0]
  // the widest gap among finishers sets the bar scale
  const finishers = sorted.filter((s) => s.finished && s.finishTime !== null)
  const slowest = finishers.length ? Math.max(...finishers.map((s) => s.finishTime ?? 0)) : 0
  const spread = Math.max(0.01, slowest - (winner?.finishTime ?? 0))
  const maxDist = Math.max(1, ...sorted.map((s) => s.distance))

  // podium order: 2nd, 1st, 3rd
  const order = podium.length === 3 ? [podium[1], podium[0], podium[2]] : podium.length === 2 ? [podium[1], podium[0]] : podium

  return (
    <div className="flex flex-col">
      <h2 className="font-display text-2xl font-bold uppercase italic short:text-xl">{title}</h2>

      {/* podium */}
      <div className="mt-4 grid grid-cols-3 items-end gap-2 sm:gap-3 short:mt-2" style={{ gridTemplateColumns: `repeat(${order.length}, minmax(0, 1fr))` }}>
        {order.map((s, i) => {
          const ch = getCharacter(s.charId)
          const first = s.position === 1
          const step = first ? 'h-24 sm:h-28 short:h-16' : s.position === 2 ? 'h-16 sm:h-20 short:h-11' : 'h-11 sm:h-14 short:h-8'
          return (
            <motion.div
              key={s.id}
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24, delay: reduce ? 0 : [0.12, 0, 0.18][i] ?? 0, ease: EASE }}
              className="flex min-w-0 flex-col items-center"
            >
              {s.isPlayer && <span className="mb-1 bg-accent px-1.5 text-[11px] font-bold text-ink">YOU</span>}
              <RunnerSprite
                charId={s.charId}
                pose={first ? 'victory' : 'idle'}
                scale={first ? 4 : 3}
                animate={first}
                className={first ? 'short:h-[72px]! short:w-[60px]!' : 'short:h-[54px]! short:w-[45px]!'}
              />
              <div className={`relative mt-1 flex w-full flex-col items-center justify-start pt-2 ${step} ${first ? 'bg-accent text-ink' : 'bg-surface text-text'}`}>
                <span className="absolute inset-x-0 top-0 h-1" style={{ background: ch.color }} />
                <span className="font-display text-3xl leading-none font-black italic sm:text-4xl short:text-2xl">{s.position}</span>
              </div>
              <span className="mt-2 w-full truncate text-center font-semibold short:mt-1 short:text-sm">{s.name}</span>
              <span className={`font-mono text-sm tabular-nums short:text-xs ${s.finished || endless ? 'text-text' : s.eliminated ? 'text-danger' : 'text-muted'}`}>
                {resultFor(s, endless)}
              </span>
              {!endless && !first && s.finished && winner?.finished && (
                <span className="font-mono text-xs text-muted tabular-nums">+{((s.finishTime ?? 0) - (winner.finishTime ?? 0)).toFixed(2)}s</span>
              )}
            </motion.div>
          )
        })}
      </div>

      {/* the rest of the field */}
      {rest.length > 0 && (
        <ol className="mt-6 flex flex-col border-t border-surface short:mt-3">
          {rest.map((s, i) => {
            const gap = endless ? 1 - s.distance / maxDist : s.finished && winner?.finished ? ((s.finishTime ?? 0) - (winner.finishTime ?? 0)) / spread : null
            return (
              <motion.li
                key={s.id}
                initial={reduce ? { opacity: 0 } : { opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.2, delay: reduce ? 0 : 0.3 + Math.min(i * 0.04, 0.2), ease: EASE }}
                className={`grid grid-cols-[2rem_2rem_minmax(0,1fr)_auto] items-center gap-3 border-b border-surface py-2 pr-3 pl-2 short:py-1.5 ${s.isPlayer ? 'bg-surface/60' : ''}`}
              >
                <span className="font-display text-2xl font-black italic text-muted tabular-nums">{s.position}</span>
                <RunnerSprite charId={s.charId} pose="idle" scale={1.6} animate={false} />
                <span className="min-w-0">
                  <span className="flex items-center gap-2">
                    <span className="truncate font-semibold">{s.name}</span>
                    {s.isPlayer && <span className="shrink-0 bg-accent px-1.5 text-[11px] font-bold text-ink">YOU</span>}
                  </span>
                  {/* how far off the winner: longer bar, further back */}
                  <span className="mt-1.5 block h-1 w-full bg-bg2" aria-hidden>
                    {gap !== null && <span className="block h-full" style={{ width: `${Math.max(4, Math.min(100, gap * 100))}%`, background: getCharacter(s.charId).color }} />}
                  </span>
                </span>
                <span className="text-right font-mono text-sm tabular-nums">
                  <span className={s.finished || endless ? 'text-text' : s.eliminated ? 'text-danger' : 'text-muted'}>{resultFor(s, endless)}</span>
                  {!endless && s.finished && winner?.finished && (
                    <span className="block text-xs text-muted">+{((s.finishTime ?? 0) - (winner.finishTime ?? 0)).toFixed(2)}s</span>
                  )}
                </span>
              </motion.li>
            )
          })}
        </ol>
      )}
    </div>
  )
}

function resultFor(s: Standing, endless: boolean) {
  if (endless) return `${s.distance} m`
  if (s.finished) return formatRaceTime(s.finishTime ?? 0)
  return s.eliminated ? 'Out' : 'DNF'
}

