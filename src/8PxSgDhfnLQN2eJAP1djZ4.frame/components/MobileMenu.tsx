import React, { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ArrowLeft, Check, ChevronRight, RotateCcw, Settings, X } from 'lucide-react'

import { getCharacter, getMap } from '../../shared/game/data'
import { dailyChallenge, dailyMap, msToNextDay } from '../../shared/game/profile'
import { Logo } from '../../shared/ui/Logo'
import { RunnerSprite } from '../../shared/ui/RunnerSprite'
import { EASE, formatBestTime } from '../../shared/ui/format'


type Item = { key: string; label: string; sub?: string; done?: boolean }

/**
 * The menu on an upright phone: thumb-sized tiles in a sheet along the bottom,
 * the live race and your runner above it. Tap goes straight in; there is no
 * highlight-then-confirm like the desktop list.
 */
export function MobileMenu({
  items,
  level,
  charId,
  notice,
  daily,
  onChoose,
  onProfile,
  onSettings,
  onDismiss,
  onDaily,
}: {
  items: Item[]
  level: 'main' | 'race'
  charId: string
  notice: string | null
  daily: { best: number | null; done: boolean }
  onChoose: (i: number) => void
  onProfile: () => void
  onSettings: () => void
  onDismiss: () => void
  onDaily?: () => void
}) {
  const reduce = useReducedMotion()
  const runner = getCharacter(charId)
  const back = items.findIndex((it) => it.key === 'back')
  const cont = items.findIndex((it) => it.key === 'continue')
  const primaryKey = level === 'race' ? 'solo' : 'race'
  const primary = items.findIndex((it) => it.key === primaryKey)
  const tiles = items.map((it, i) => ({ it, i })).filter(({ it }) => it.key !== 'back' && it.key !== 'continue' && it.key !== primaryKey)

  return (
    <div className="relative z-10 flex h-full w-full flex-col md:hidden short:hidden">
      {/* top: logo and settings, over the live race */}
      <div className="flex items-start justify-between gap-3 px-5 pt-[max(1.25rem,env(safe-area-inset-top))]">
        <Logo size="sm" tagline={false} />
        <button onClick={onSettings} aria-label="Settings" className="flex h-11 w-11 shrink-0 items-center justify-center bg-ink/70 text-text transition-colors duration-150 active:bg-surface">
          <Settings className="h-5 w-5" />
        </button>
      </div>

      {/* your runner, standing on the race */}
      <div className="flex min-h-[5.5rem] flex-1 items-end px-5 pb-4">
        <button onClick={onProfile} className="flex items-end gap-3 text-left" aria-label={`${runner.name}. Open your profile.`}>
          <RunnerSprite charId={runner.id} pose={level === 'race' ? 'ready' : 'idle'} scale={3.4} />
          <span className="pb-2">
            <span className="block font-display text-4xl leading-none font-black italic" style={{ color: runner.color, textShadow: '2px 2px 0 #11151B' }}>
              {runner.name}
            </span>
            <span className="mt-1 inline-flex items-center gap-1 bg-ink/80 px-2 py-0.5 text-xs font-semibold text-text">
              Change runner <ChevronRight className="h-3 w-3" />
            </span>
          </span>
        </button>
      </div>

      {/* the sheet: everything you tap */}
      <div
        className="flex min-h-0 shrink flex-col gap-3 overflow-y-auto bg-bg px-5 pt-8 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
        style={{ clipPath: 'polygon(0 18px, 100% 0, 100% 100%, 0 100%)' }}
      >
        {notice && (
          <div role="status" className="flex items-start gap-2 border-l-4 border-accent bg-bg2 py-2 pr-1 pl-3 text-sm">
            <p className="min-w-0 flex-1 text-text">{notice}</p>
            <button onClick={onDismiss} aria-label="Dismiss" className="flex h-8 w-8 shrink-0 items-center justify-center text-muted">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={level}
            initial={reduce ? { opacity: 0 } : { opacity: 0, x: level === 'race' ? 20 : -20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, x: level === 'race' ? -20 : 20 }}
            transition={{ duration: 0.15, ease: EASE }}
            className="flex flex-col gap-2.5"
          >
            {level === 'race' && back >= 0 && (
              <button onClick={() => onChoose(back)} className="-ml-1 flex h-10 items-center gap-2 self-start pr-3 font-display text-2xl font-extrabold uppercase italic text-text">
                <ArrowLeft className="h-5 w-5" strokeWidth={3} />
                Race
              </button>
            )}

            {level === 'main' && cont >= 0 && (
              <button
                onClick={() => onChoose(cont)}
                className="flex h-12 items-center gap-3 bg-bg2 px-4 text-left transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.98]"
              >
                <RotateCcw className="h-4 w-4 shrink-0 text-accent" strokeWidth={3} />
                <span className="font-display text-xl leading-none font-extrabold whitespace-nowrap uppercase italic">{items[cont].label}</span>
                <span className="min-w-0 flex-1 truncate text-right text-xs text-muted">{items[cont].sub}</span>
              </button>
            )}

            {primary >= 0 && (
              <button
                onClick={() => onChoose(primary)}
                className="clip-angle-sm flex h-[72px] items-center justify-between gap-3 bg-accent px-5 text-left text-ink transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.98]"
              >
                <span className="min-w-0">
                  <span className="block font-display text-4xl leading-none font-black uppercase italic">{items[primary].label}</span>
                  {items[primary].sub && <span className="mt-1 block truncate text-xs font-semibold">{items[primary].sub}</span>}
                </span>
                <ChevronRight className="h-7 w-7 shrink-0" strokeWidth={3} />
              </button>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              {tiles.map(({ it, i }) => (
                <button
                  key={it.key}
                  onClick={() => onChoose(i)}
                  className="clip-angle-sm flex min-h-[76px] flex-col justify-between gap-1 bg-surface px-4 py-3 text-left transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.98]"
                >
                  <span className="flex items-center gap-1.5 font-display text-2xl leading-none font-extrabold whitespace-nowrap uppercase italic">
                    {it.label}
                    {it.done && <Check className="h-4 w-4 text-success" strokeWidth={4} aria-label="Done" />}
                  </span>
                  {it.sub && <span className="line-clamp-2 text-[11px] leading-tight text-muted">{it.sub}</span>}
                </button>
              ))}
            </div>
          </motion.div>
        </AnimatePresence>

        {level === 'main' && <DailyCard best={daily.best} done={daily.done} onPlay={onDaily} />}
      </div>
    </div>
  )
}

/** Today's run as one tappable strip: map, your best, the challenge. */
function DailyCard({ best, done, onPlay }: { best: number | null; done: boolean; onPlay?: () => void }) {
  const m = getMap(dailyMap())
  const challenge = dailyChallenge()
  const [left, setLeft] = useState(msToNextDay())
  useEffect(() => {
    const t = setInterval(() => setLeft(msToNextDay()), 30000)
    return () => clearInterval(t)
  }, [])
  const h = Math.floor(left / 3600000)
  const min = Math.floor((left % 3600000) / 60000)
  return (
    <button
      onClick={onPlay}
      className="flex items-stretch gap-3 border-t border-surface pt-3 text-left transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.99]"
    >
      <span className="w-1 shrink-0 -skew-x-12 bg-accent" />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="font-display text-lg font-extrabold whitespace-nowrap uppercase italic text-accent">Daily run</span>
          <span className="font-mono text-[11px] whitespace-nowrap text-muted tabular-nums">
            {h}h {min}m left
          </span>
        </span>
        <span className="block truncate text-xs text-muted">
          {m.name} · {best ? `best ${formatBestTime(best)}` : 'not run yet'}
        </span>
        <span className={`mt-0.5 flex items-center gap-1.5 text-xs ${done ? 'text-success' : 'text-text'}`}>
          {done && <Check className="h-3 w-3 shrink-0" strokeWidth={3} />}
          <span className="truncate">{challenge.text}</span>
        </span>
      </span>
    </button>
  )
}

