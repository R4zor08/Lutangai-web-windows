import React from 'react'
import { AnimatePresence, motion } from 'framer-motion'

import type { Hud } from '../../shared/game/RaceView'
import { RunnerSprite } from '../../shared/ui/RunnerSprite'
import { EASE } from '../../shared/ui/format'

/**
 * The start, from the lineup to GO. A checkered gate with three lights hangs over
 * everything. During the lineup every runner slides onto the grid in their ready stance
 * under their nickname; then the grid steps back, the lights come on one at a time with a
 * big 3, 2, 1, and all three turn green for GO.
 *
 * Driven only by the HUD's phase and lights, which come from the same clock as the race
 * (and from the room's shared clock online), so every device shows the same beat.
 */
export function StartSequence({ hud, reduce }: { hud: Hud; reduce: boolean }) {
  const go = hud.phase === 'racing'
  const lineup = hud.phase === 'lineup'
  // lights 1..3 are the count, 4 is GO
  const lit = go ? 3 : hud.phase === 'countdown' ? Math.min(3, hud.lights) : 0
  const count = go ? 'GO!' : hud.phase === 'countdown' && hud.lights >= 1 && hud.lights <= 3 ? String(4 - hud.lights) : null

  return (
    <motion.div
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.2, ease: EASE }}
      className="absolute inset-0 flex flex-col items-center justify-center gap-3 short:gap-1.5"
      aria-live="assertive"
    >
      <Gate lit={lit} go={go} />

      <div className="relative flex min-h-[7.5rem] w-full items-start justify-center short:min-h-[5.5rem]">
        <AnimatePresence mode="popLayout" initial={false}>
          {lineup ? (
            <Grid key="grid" hud={hud} reduce={reduce} />
          ) : count ? (
            <motion.span
              key={count}
              initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 1.25 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
              transition={{ duration: 0.18, ease: EASE }}
              className={`font-display block text-[7.5rem] leading-none font-black italic sm:text-[9rem] short:text-[5.5rem] ${go ? 'text-accent' : 'text-text'}`}
              style={{ textShadow: '5px 5px 0 #11151B', WebkitTextStroke: '2px #11151B' }}
            >
              {count}
            </motion.span>
          ) : (
            <motion.div
              key="ready"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15, ease: EASE }}
              className="flex flex-col items-center"
            >
              <span className="font-display text-6xl leading-none font-black uppercase italic short:text-5xl" style={{ textShadow: '4px 4px 0 #11151B', WebkitTextStroke: '1.5px #11151B' }}>
                Ready
              </span>
              <span className="mt-2 bg-ink/80 px-3 py-1 text-sm font-semibold whitespace-nowrap">Space, click or tap to flip gravity</span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  )
}

/** The starting gate: a checkered beam with three lights, red as they count, green for GO. */
function Gate({ lit, go }: { lit: number; go: boolean }) {
  return (
    <div className="flex items-stretch shadow-[4px_4px_0_#11151B]" role="img" aria-label={go ? 'Go' : `${lit} of 3 lights on`}>
      <span className="checker w-8 sm:w-12" />
      <div className="flex items-center gap-2 bg-ink px-3 py-2 sm:gap-3 sm:px-4 short:py-1.5">
        {[0, 1, 2].map((i) => {
          const on = go || i < lit
          return (
            <span
              key={i}
              className={`h-6 w-6 rounded-full border-2 border-[#0b0e12] transition-[background-color,box-shadow] duration-100 sm:h-8 sm:w-8 short:h-5 short:w-5 ${
                go ? 'bg-success shadow-[0_0_0_3px_rgba(101,201,77,0.35)]' : on ? 'bg-danger shadow-[0_0_0_3px_rgba(232,75,75,0.35)]' : 'bg-surface'
              }`}
            />
          )
        })}
      </div>
      <span className="checker w-8 sm:w-12" />
    </div>
  )
}

/** Everyone on the grid in their ready stance, nickname over each, you in gold. */
function Grid({ hud, reduce }: { hud: Hud; reduce: boolean }) {
  return (
    <motion.ol
      exit={{ opacity: 0, y: 8 }}
      transition={{ duration: 0.18, ease: EASE }}
      className="flex max-w-full flex-wrap justify-center gap-1.5 px-2 sm:gap-2.5"
      aria-label="Starting grid"
    >
      {hud.field.map((r, i) => {
        const em = r.emote && hud.wall - r.emote.at < 1.8 ? r.emote : null
        return (
          <motion.li
            key={r.id}
            initial={reduce ? { opacity: 0 } : { opacity: 0, x: 28 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.22, delay: Math.min(i * 0.05, 0.35), ease: EASE }}
            className="relative flex w-[4.5rem] flex-col items-center sm:w-24"
          >
            {/* nickname tag, the way it shows over the runner on the track */}
            <span
              className={`font-display relative z-10 max-w-full truncate px-1.5 text-xs leading-tight font-black uppercase italic sm:text-sm ${r.isPlayer ? 'bg-accent text-ink' : 'bg-ink text-text'}`}
            >
              {r.isPlayer ? 'You' : r.name}
            </span>
            <span className="h-1.5 w-px" style={{ background: r.color }} />
            <div className={`relative flex w-full flex-col items-center -skew-x-6 pt-1 ${r.isPlayer ? 'bg-accent/90' : 'bg-ink/80'}`}>
              <span className="absolute inset-x-0 top-0 h-1" style={{ background: r.color }} />
              <span className="skew-x-6">
                <RunnerSprite charId={r.charId} pose="ready" scale={2.8} className="short:h-[50px]! short:w-[42px]!" />
              </span>
              <span className={`font-mono w-full skew-x-6 pb-0.5 text-center text-[10px] font-bold ${r.isPlayer ? 'text-ink' : 'text-muted'}`}>P{i + 1}</span>
            </div>
            <AnimatePresence>
              {em && (
                <motion.span
                  key={em.at}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15, ease: EASE }}
                  className="absolute -top-6 bg-text px-2 py-0.5 font-mono text-[10px] font-bold whitespace-nowrap uppercase text-ink"
                >
                  {em.text}
                </motion.span>
              )}
            </AnimatePresence>
          </motion.li>
        )
      })}
    </motion.ol>
  )
}
