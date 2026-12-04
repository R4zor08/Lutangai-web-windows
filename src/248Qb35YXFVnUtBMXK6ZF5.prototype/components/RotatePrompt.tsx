import React, { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Maximize } from 'lucide-react'

import { RunnerSprite } from '../../shared/ui/RunnerSprite'

/**
 * Phones and tablets held upright (the `upright` variant): LUTANGAI is landscape-only
 * there, on every screen, so the game asks to be turned. Where the browser allows it,
 * one tap goes fullscreen and locks to landscape.
 */
export function RotatePrompt({ charId }: { charId: string }) {
  const reduce = useReducedMotion()
  const [failed, setFailed] = useState(false)
  const canLock = typeof document !== 'undefined' && !!document.documentElement.requestFullscreen

  const lock = async () => {
    try {
      await document.documentElement.requestFullscreen?.()
      const o = typeof screen !== 'undefined' ? (screen.orientation as (ScreenOrientation & { lock?: (o: string) => Promise<void> }) | undefined) : undefined
      if (!o?.lock) {
        setFailed(true)
        return
      }
      await o.lock('landscape')
    } catch {
      setFailed(true)
    }
  }

  return (
    <div
      className="absolute inset-0 z-50 hidden overflow-y-auto bg-bg px-6 py-5 text-center text-text upright:flex sm:px-8"
      role="dialog"
      aria-modal="true"
      aria-label="Turn your screen sideways"
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="mx-auto my-auto flex w-full max-w-sm flex-col items-center gap-5 sm:gap-8">
        {/* the phone, turning on its side, with your runner on its screen */}
        <motion.div
          className="flex h-32 w-20 items-center justify-center rounded-[14px] border-4 border-text bg-bg2 sm:h-40 sm:w-24"
          animate={reduce ? undefined : { rotate: [0, 0, -90, -90, 0] }}
          transition={reduce ? undefined : { duration: 2.4, times: [0, 0.35, 0.47, 0.88, 1], ease: [0.23, 1, 0.32, 1], repeat: Infinity }}
        >
          <span className="rotate-90">
            <RunnerSprite charId={charId} pose="run" scale={2.2} className="max-sm:h-[44px]! max-sm:w-[37px]!" />
          </span>
        </motion.div>

        <div>
          <h2 className="font-display text-4xl leading-[0.9] font-black uppercase italic sm:text-5xl">
            Turn your{' '}
            <br />
            <span className="text-accent">screen sideways</span>
          </h2>
          <p className="mx-auto mt-3 max-w-xs text-sm text-muted sm:mt-4 sm:text-base">LUTANGAI plays in landscape on phones and iPads, so the track ahead always fits.</p>
        </div>

        {canLock && (
          <div className="flex flex-col items-center gap-2">
            <button
              onClick={lock}
              className="clip-angle font-display inline-flex h-12 items-center gap-2 bg-accent px-6 text-xl font-extrabold whitespace-nowrap uppercase italic text-ink transition-transform duration-150 active:scale-[0.98]"
            >
              <Maximize className="h-5 w-5" />
              Play fullscreen
            </button>
            <p className="text-xs text-muted">{failed ? 'This browser cannot lock the screen. Turn your phone by hand.' : 'Or just turn your device. Rotation lock needs to be off.'}</p>
          </div>
        )}
      </div>
    </div>
  )
}
