import React, { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'

import { ATLAS } from '../shared/assets/characters'
import { BG, MAPS } from '../shared/game/data'
import { preloadAll } from '../shared/game/sprites'
import { Logo } from '../shared/ui/Logo'
import { RunnerSprite } from '../shared/ui/RunnerSprite'
import { EASE, isUpright } from '../shared/ui/format'

type Props = Partial<typeof args> & { onDone?: () => void }


export default function Loading(props: Props) {
  const { state, charId, next, onDone } = { ...args, ...props }
  const [bgReady, setBgReady] = useState(false)
  const reduce = useReducedMotion()
  const [real, setReal] = useState(state === 'ready' ? 1 : 0)
  const [shown, setShown] = useState(state === 'ready' ? 1 : 0)
  const doneRef = useRef(onDone)
  doneRef.current = onDone
  const done = shown >= 1
  // everything already cached: the bar runs fast and the hand-off is quick
  const [mounted] = useState(() => performance.now())
  const fastRef = useRef(false)
  if (real >= 1 && !fastRef.current && performance.now() - mounted < 400) fastRef.current = true
  // the runner switches gravity on its own as the bar fills: the game's one move
  const flips = Math.min(Math.floor((shown * 100) / FLIP_EVERY), Math.floor(99 / FLIP_EVERY))
  const ceiling = !done && flips % 2 === 1

  // real progress: every character atlas and every map backdrop
  useEffect(() => {
    if (state === 'ready') return
    const srcs = [...Object.values(ATLAS), ...MAPS.map((m) => m.theme.bg), BG.menu]
    return preloadAll(srcs, setReal)
  }, [state])

  // the bar follows real progress, eased so the runner glides instead of jumping
  useEffect(() => {
    let raf = 0
    let last = performance.now()
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      setShown((s) => {
        const target = state === 'ready' ? 1 : real
        const next = s + Math.min(target - s, (fastRef.current ? 4 : 1.6) * dt)
        return target - next < 0.002 ? target : next
      })
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [real, state])

  // hand off a beat after loading finishes; any key or tap skips the wait
  useEffect(() => {
    if (!done) return
    const t = setTimeout(() => doneRef.current?.(), fastRef.current ? 200 : 600)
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
  }, [done])

  return (
    <main className="no-touch relative flex h-screen w-full items-center justify-center overflow-hidden bg-bg px-8 text-text">
      {/* the menu's world, barely there, so the hand-off to it feels continuous */}
      <motion.img
        src={BG.menu}
        alt=""
        onLoad={() => setBgReady(true)}
        initial={false}
        animate={{ opacity: bgReady ? 0.14 : 0 }}
        transition={{ duration: 0.3, ease: EASE }}
        className="absolute inset-0 h-full w-full object-cover"
      />
      <div className="relative flex w-full max-w-xl flex-col items-center gap-14 short:gap-8">
        <motion.div
          initial={reduce ? false : { opacity: 0, x: -32, skewX: -12 }}
          animate={{ opacity: 1, x: 0, skewX: 0 }}
          transition={{ duration: 0.28, ease: EASE }}
        >
          <Logo size="lg" />
        </motion.div>

        <div className="w-full select-none">
          {/* the bar is a sliver of track: a floor, a ceiling, and you between them */}
          <div className="relative h-12">
            <div className="absolute inset-x-0 top-0 h-0.5 bg-surface" />
            <div className="absolute inset-x-0 bottom-0 h-0.5 bg-surface" />
            <div className="absolute top-0 left-0 h-0.5 bg-accent" style={{ width: `${shown * 100}%` }} />
            <div className="absolute bottom-0 left-0 h-0.5 bg-accent" style={{ width: `${shown * 100}%` }} />
            <div className="checker absolute top-0 right-0 bottom-0 w-1.5 opacity-60" />
            {/* a streak where the runner switched gravity, gone in a blink */}
            {!reduce && (
              <AnimatePresence>
                {flips > 0 && !done && (
                  <motion.div
                    key={flips}
                    initial={{ opacity: 0.9, scaleX: 1 }}
                    animate={{ opacity: 0, scaleX: 0.4 }}
                    transition={{ duration: 0.28, ease: EASE }}
                    className="absolute top-0 bottom-0 w-1 -translate-x-1/2 bg-accent"
                    style={{ left: `${flips * FLIP_EVERY}%` }}
                  />
                )}
              </AnimatePresence>
            )}
            {/* at the line the runner dashes off: loading is done, the game takes over */}
            <motion.div
              className="absolute bottom-0.5"
              style={{ left: `calc(${shown * 100}% - 20px)` }}
              animate={done && !reduce ? { x: 36, opacity: 0, y: 0, scaleY: 1 } : { x: 0, opacity: 1, y: ceiling ? -20 : 0, scaleY: ceiling ? -1 : 1 }}
              transition={{ duration: reduce ? 0 : done ? 0.22 : 0.16, ease: EASE }}
            >
              <RunnerSprite charId={charId} pose="run" scale={1.2} />
            </motion.div>
          </div>

          <div className="mt-4 flex items-baseline justify-between font-mono text-xs tracking-wide">
            <span className={`transition-colors duration-150 ${done ? 'text-accent' : 'text-muted'}`}>
              {done ? (next === 'tutorial' ? 'READY · TUTORIAL NEXT' : 'READY') : 'LOADING'}
            </span>
            <span className="tabular-nums text-text">{Math.round(shown * 100)}%</span>
          </div>
          {next === 'tutorial' && (
            <p className="mt-8 text-center text-sm text-muted short:mt-4">New here? A short tutorial runs first, then the menu.</p>
          )}
        </div>
      </div>
    </main>
  )
}

export const args = {
  state: 'loading',
  charId: 'ember',
  next: 'tutorial',
}

export const argTypes = {
  state: { control: 'radio', options: ['loading', 'ready'] },
  next: { control: 'radio', options: ['tutorial', 'menu'] },
  charId: { control: 'select', options: ['ember', 'dash', 'leaf', 'spark', 'mist', 'rush', 'pixie', 'wave'] },
}

/** percent of the bar between gravity switches */
const FLIP_EVERY = 20
