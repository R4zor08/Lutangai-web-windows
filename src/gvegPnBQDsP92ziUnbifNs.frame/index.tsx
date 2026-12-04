import React, { useEffect, useRef } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'

import { BG, CHARACTERS } from '../shared/game/data'
import { GAME_VERSION } from '../shared/game/constants'
import { Logo } from '../shared/ui/Logo'
import { RunnerSprite } from '../shared/ui/RunnerSprite'
import { EASE, isUpright } from '../shared/ui/format'

type Props = Partial<typeof args> & { onSplashDone?: () => void; onStart?: () => void }

/**
 * The game's front door, in two beats. The splash is the brand on charcoal, a single
 * gold speed line drawn under it, gone in about a second. The title is the whole cast
 * on the start line under the logo, waiting for one key or tap.
 */
export default function Title(props: Props) {
  const { state, charId, onSplashDone, onStart } = { ...args, ...props }
  const reduce = useReducedMotion()
  const doneRef = useRef(onSplashDone)
  doneRef.current = onSplashDone
  const startRef = useRef(onStart)
  startRef.current = onStart

  // the splash hands off on its own; any key or tap skips it
  useEffect(() => {
    if (state !== 'splash') return
    const t = setTimeout(() => doneRef.current?.(), reduce ? 600 : 1300)
    const skip = () => {
      if (isUpright()) return
      doneRef.current?.()
    }
    window.addEventListener('keydown', skip)
    window.addEventListener('pointerdown', skip)
    return () => {
      clearTimeout(t)
      window.removeEventListener('keydown', skip)
      window.removeEventListener('pointerdown', skip)
    }
  }, [state, reduce])

  // the title waits for one key or tap
  useEffect(() => {
    if (state !== 'title') return
    const go = (e: Event) => {
      if (isUpright()) return
      if (e instanceof KeyboardEvent && (e.metaKey || e.ctrlKey || e.altKey)) return
      startRef.current?.()
    }
    // a beat before listening, so the tap that ended the splash is not read as a start
    const t = setTimeout(() => {
      window.addEventListener('keydown', go)
      window.addEventListener('pointerdown', go)
    }, 250)
    return () => {
      clearTimeout(t)
      window.removeEventListener('keydown', go)
      window.removeEventListener('pointerdown', go)
    }
  }, [state])

  // your runner leads the line, the other seven follow
  const cast = [CHARACTERS.find((c) => c.id === charId) ?? CHARACTERS[0], ...CHARACTERS.filter((c) => c.id !== charId)]

  return (
    <main className="no-touch relative flex h-screen w-full flex-col items-center justify-center overflow-hidden bg-bg text-text">
      <AnimatePresence mode="wait" initial={false}>
        {state === 'splash' ? (
          <motion.div
            key="splash"
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: EASE }}
            className="flex flex-col items-center gap-5"
          >
            <motion.div
              initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.28, ease: EASE }}
            >
              <Logo size="lg" tagline={false} />
            </motion.div>
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.2, delay: 0.3, ease: EASE }}
              className="font-display text-lg font-bold tracking-wide text-muted italic"
            >
              An original gravity racer
            </motion.p>
          </motion.div>
        ) : (
          <motion.div
            key="title"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.2, ease: EASE }}
            className="absolute inset-0 flex flex-col"
          >
            {/* the menu's painted world behind everything */}
            <img src={BG.menu} alt="" className="absolute inset-0 h-full w-full object-cover opacity-40" />
            <div className="absolute inset-0 bg-bg/55" />

            <div className="relative flex flex-1 flex-col items-center justify-center gap-6 px-6 short:gap-3">
              <motion.div
                initial={reduce ? false : { opacity: 0, x: -32, skewX: -12 }}
                animate={{ opacity: 1, x: 0, skewX: 0 }}
                transition={{ duration: 0.28, ease: EASE }}
              >
                <Logo size="lg" />
              </motion.div>
              {/* the prompt sits under the logo, clear of the lineup */}
              <motion.p
                animate={reduce ? undefined : { opacity: [1, 0.35, 1] }}
                transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
                className="font-display bg-ink/80 px-4 py-1 text-xl font-black tracking-wide whitespace-nowrap uppercase italic text-accent short:text-lg"
              >
                <span className="hidden sm:inline">Press any key</span>
                <span className="sm:hidden">Tap to start</span>
              </motion.p>
            </div>

            {/* the start line: every runner in their ready stance, on one strip of track */}
            <div className="relative">
              <div className="mx-auto flex max-w-5xl items-end justify-center gap-0 px-4 sm:gap-2">
                {cast.map((c, i) => (
                  <motion.div
                    key={c.id}
                    initial={reduce ? { opacity: 0 } : { opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.22, delay: 0.15 + i * 0.04, ease: EASE }}
                    className="flex min-w-0 flex-col items-center"
                  >
                    <RunnerSprite charId={c.id} pose={i === 0 ? 'ready' : 'idle'} scale={2.6} className="max-sm:h-[46px]! max-sm:w-[38px]! short:h-[46px]! short:w-[38px]!" />
                    <span className="font-display mt-1 hidden text-xs font-black tracking-wide italic sm:block short:hidden" style={{ color: c.color }}>
                      {c.name}
                    </span>
                  </motion.div>
                ))}
              </div>
              {/* the floor they stand on, with the start line in gold */}
              <div className="relative mt-1 h-3 bg-plat">
                <div className="absolute inset-x-0 top-0 h-0.5 bg-plat-hi" />
                <div className="checker absolute top-0 bottom-0 left-1/2 w-3 -translate-x-1/2" />
              </div>
              <div className="h-10 bg-ink short:h-6" />
            </div>

            <p className="absolute right-3 bottom-2 font-mono text-[10px] text-muted short:bottom-1">{GAME_VERSION}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  )
}

export const args = {
  state: 'title',
  charId: 'ember',
}

export const argTypes = {
  state: { control: 'radio', options: ['splash', 'title'] },
  charId: { control: 'select', options: ['ember', 'dash', 'leaf', 'spark', 'mist', 'rush', 'pixie', 'wave'] },
}
