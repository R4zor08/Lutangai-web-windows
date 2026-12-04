import React, { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ArrowLeft, Check, Lock, RotateCcw, Settings, X } from 'lucide-react'

import { BG, CHARACTERS, getCharacter, getMap, RACE_MAPS, TIPS } from '../shared/game/data'
import { clearStaleGhosts, dailyChallenge, dailyMap, loadProfile, markSeen, msToNextDay, OUTFITS, outfitFor, saveProfile, today } from '../shared/game/profile'
import { primaryKey } from '../shared/game/settings'
import { installKind, onInstallChange, promptInstall } from '../shared/game/install'
import { wearOutfit } from '../shared/game/sprites'
import { DEFAULT_CONFIG, type GameMode } from '../shared/game/race'
import { RaceView, type Quality } from '../shared/game/RaceView'
import { sfx } from '../shared/game/audio'
import type { Pose } from '../shared/game/sprites'
import { Logo } from '../shared/ui/Logo'
import { RunnerSprite } from '../shared/ui/RunnerSprite'
import { EASE, formatBestTime, isUpright } from '../shared/ui/format'

import { MobileMenu } from './components/MobileMenu'
import { SettingsPanel } from './components/SettingsPanel'

type Props = Partial<typeof args> & {
  onSelect?: (mode: GameMode) => void
  onContinue?: () => void
  onDaily?: () => void
  /** the screens that are not a race: your best times, and who made the game */
  onOpen?: (screen: 'leaderboards' | 'credits') => void
  onCharacter?: (id: string) => void
  onSound?: (on: boolean) => void
  onQuality?: (q: Quality) => void
  /** just finished the first-run tutorial */
  welcome?: boolean
}


export default function MainMenu(props: Props) {
  const { demo, quality, sound, charId, onSelect, onContinue, onDaily, onOpen, onCharacter, onSound, onQuality, welcome } = { ...args, ...props }
  const reduce = useReducedMotion()
  const [profile] = useState(() => loadProfile())
  // the one note worth showing: you just finished the tutorial
  const [notice, setNotice] = useState<{ id: string; text: string } | null>(() => {
    // ghosts from older track rules are cleared quietly
    clearStaleGhosts()
    if (welcome) return { id: 'welcome', text: "Tutorial done. Pick Race for a real one, or try today's daily run." }
    return null
  })
  const last = profile.last && profile.last.mode !== 'online' && profile.last.mode !== 'tutorial' ? profile.last : null
  const [level, setLevel] = useState<'main' | 'race'>('main')
  const fresh = !profile.tutorialDone && profile.stats.races === 0
  const mainItems = MAIN_ITEMS.map((it) => (it.key === 'race' && fresh ? { ...it, sub: 'New here? The tutorial is in here' } : it))
  const raceItems = RACE_ITEMS.map((it) => (it.key === 'tutorial' && profile.tutorialDone ? { ...it, done: true } : it))
  const items: Item[] =
    level === 'race'
      ? raceItems
      : [...(last ? [{ key: 'continue', label: 'Race again', sub: `${getMap(last.mapId).name} as ${getCharacter(charId).name}` }] : []), ...mainItems]
  // start on the item you picked last time
  const [active, setActive] = useState(() => Math.max(0, items.findIndex((it) => it.key === profile.menuItem?.split(':')[0])))
  const activeRef = useRef(0)
  activeRef.current = active
  const navRef = useRef<HTMLElement>(null)
  const [demoRun, setDemoRun] = useState(() => ({ seed: (Math.random() * 1e9) | 0, map: 0 }))
  const [panel, setPanel] = useState<'none' | 'settings' | 'profile'>('none')
  const runner = getCharacter(charId)
  const hovered = items[active]?.key ?? 'race'
  // the live race behind the menu previews what is highlighted
  const map = hovered === 'endless' ? getMap('endless-run') : RACE_MAPS[demoRun.map % RACE_MAPS.length]

  const goLevel = (l: 'main' | 'race') => {
    setLevel(l)
    const saved = loadProfile().menuItem
    if (l === 'race') {
      const k = saved?.split(':')[1]
      setActive(Math.max(0, RACE_ITEMS.findIndex((it) => it.key === k)))
    } else setActive(0)
  }

  const choose = (i: number) => {
    const it = items[i]
    if (!it) return
    sfx.switch()
    if (it.key !== 'back') saveProfile({ menuItem: level === 'race' ? `race:${it.key}` : it.key })
    if (it.key === 'continue') onContinue?.()
    else if (it.key === 'race') goLevel('race')
    else if (it.key === 'back') goLevel('main')
    else if (it.key === 'leaderboards' || it.key === 'credits') onOpen?.(it.key)
    else onSelect?.(it.key as GameMode)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isUpright()) return
      if (panel !== 'none') {
        if (e.code === 'Escape') setPanel('none')
        return
      }
      if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault()
        sfx.click()
        setActive((a) => (a + 1) % items.length)
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault()
        sfx.click()
        setActive((a) => (a - 1 + items.length) % items.length)
      } else if (e.code === 'Enter' || e.code === 'Space') {
        const focused = document.activeElement as HTMLElement | null
        const tag = focused?.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
        if ((tag === 'BUTTON' || tag === 'A') && (!navRef.current || !navRef.current.contains(focused))) return
        e.preventDefault()
        choose(activeRef.current)
      } else if ((e.code === 'Escape' || e.code === 'Backspace') && level === 'race') {
        e.preventDefault()
        goLevel('main')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <main className="relative h-screen w-full overflow-hidden bg-bg text-text">
      {!demo && <img src={BG.menu} alt="" className="absolute inset-0 h-full w-full object-cover" />}
      {demo && (
        <RaceView
          demo
          fit="cover"
          quality={quality as Quality}
          seed={demoRun.seed}
          config={{ ...DEFAULT_CONFIG, mapId: map.id, aiCount: 5, difficulty: 'hard', length: 'short', checkpoints: false }}
          onOver={() => setDemoRun((d) => ({ seed: (Math.random() * 1e9) | 0, map: d.map + 1 }))}
          className="absolute inset-0"
        />
      )}
      {/* a dark wash keeps the menu readable over the live race */}
      <div className="pointer-events-none absolute inset-0 bg-ink/35" />

      {/* phones held upright: a sheet of big tiles along the bottom */}
      <MobileMenu
        items={items}
        level={level}
        charId={charId}
        notice={notice?.text ?? null}
        daily={{ best: profile.daily.date === today() ? profile.daily.best : null, done: profile.daily.date === today() && !!profile.daily.done }}
        onChoose={choose}
        onProfile={() => setPanel('profile')}
        onSettings={() => setPanel('settings')}
        onDismiss={() => {
          if (notice) markSeen(notice.id)
          setNotice(null)
        }}
        onDaily={() => {
          sfx.switch()
          onDaily?.()
        }}
      />

      {/* desktop and phones on their side: the arcade list, keyboard first */}
      <div className="relative z-10 hidden h-full w-full flex-col overflow-y-auto bg-bg/90 px-10 py-8 md:flex md:w-[460px] short:flex short:w-[min(400px,55%)] short:px-6 short:py-3">
        <div className="flex items-start justify-between gap-4 pt-2">
          <Logo size="lg" />
          <button
            onClick={() => setPanel((p) => (p === 'settings' ? 'none' : 'settings'))}
            aria-label="Settings"
            aria-expanded={panel === 'settings'}
            className="flex h-11 w-11 items-center justify-center text-muted transition-colors duration-150 hover:bg-surface hover:text-text"
          >
            <Settings className="h-5 w-5" />
          </button>
        </div>

        <nav ref={navRef} className="my-auto flex flex-col py-6 short:py-2" aria-label={level === 'race' ? 'Race' : 'Main menu'}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={level}
              initial={reduce ? { opacity: 0 } : { opacity: 0, x: level === 'race' ? 24 : -24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, x: level === 'race' ? -24 : 24 }}
              transition={{ duration: 0.15, ease: EASE }}
              className="flex flex-col"
            >
              {level === 'race' && <p className="mb-2 font-display text-lg font-bold uppercase italic text-muted">Race</p>}
              {items.map((item, i) => {
                const on = i === active
                const back = item.key === 'back'
                return (
                  <button
                    key={item.key}
                    onMouseEnter={() => setActive(i)}
                    onFocus={() => setActive(i)}
                    onClick={() => choose(i)}
                    className={`group relative flex items-center gap-4 text-left outline-none ${back ? 'mt-2 py-1 short:mt-0' : 'py-2 short:py-1'}`}
                  >
                    <span
                      className={`w-1.5 -skew-x-12 transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] ${back ? 'h-6 short:h-5' : 'h-10 short:h-7'} ${on ? 'scale-y-100 bg-accent' : 'scale-y-50 bg-surface'}`}
                    />
                    <span className="min-w-0 flex-1">
                      <span
                        className={`font-display flex items-center gap-2 leading-none font-extrabold whitespace-nowrap uppercase italic transition-[color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] ${back ? 'text-xl short:text-lg' : 'text-[40px] short:text-[28px]'} ${on ? 'translate-x-1 text-accent' : back ? 'text-muted' : 'text-text'}`}
                      >
                        {item.key === 'continue' && <RotateCcw className="h-6 w-6" strokeWidth={3} />}
                        {back && <ArrowLeft className="h-5 w-5" strokeWidth={3} />}
                        {item.label}
                        {item.done && (
                          <span className="ml-1 flex items-center gap-1 bg-success px-1.5 py-0.5 font-sans text-xs font-bold not-italic text-ink normal-case">
                            <Check className="h-3 w-3" strokeWidth={4} /> Done
                          </span>
                        )}
                      </span>
                      {item.sub && (
                        <span className={`mt-1 block truncate text-sm transition-colors duration-150 short:mt-0.5 short:text-xs ${on ? 'text-text' : 'text-muted short:hidden'}`}>{item.sub}</span>
                      )}
                    </span>
                  </button>
                )
              })}
            </motion.div>
          </AnimatePresence>
        </nav>

        {notice && (
          <div role="status" className="mb-4 flex items-start gap-3 border-l-4 border-accent bg-ink/70 py-2 pr-1 pl-3 text-sm short:mb-2 short:text-xs">
            <p className="min-w-0 flex-1 text-text">{notice.text}</p>
            <button
              onClick={() => {
                markSeen(notice.id)
                setNotice(null)
              }}
              aria-label="Dismiss"
              className="flex h-8 w-8 shrink-0 items-center justify-center text-muted transition-colors duration-150 hover:text-text"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        {!notice && !demo && !profile.seen?.includes('install') && <InstallOffer />}
        <DailyLine
          best={profile.daily.date === today() ? profile.daily.best : null}
          done={profile.daily.date === today() && !!profile.daily.done}
          onPlay={onDaily}
        />
        <p className="mt-4 text-xs text-muted short:hidden">
          <Key>{primaryKey('flip')}</Key> or tap to flip · <Key>{primaryKey('sprint')}</Key> to sprint · <Key>{primaryKey('skill')}</Key> for skills
        </p>
      </div>

      {/* desktop: your runner, large, reacting to the highlighted mode; click for your profile */}
      <button
        onClick={() => setPanel('profile')}
        className="group absolute right-8 bottom-8 z-10 hidden items-end gap-4 md:flex short:right-5 short:bottom-4 short:flex short:max-w-[44%]"
        aria-label={`${runner.name}. Open your profile.`}
      >
        <span className="min-w-0 pb-3 text-right">
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={runner.id}
              initial={reduce ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.16, ease: EASE }}
              className="block font-display text-5xl leading-none font-black italic short:text-3xl"
              style={{ color: runner.color, textShadow: '3px 3px 0 #11151B' }}
            >
              {runner.name}
            </motion.span>
          </AnimatePresence>
          <span className="mt-1 block bg-ink/80 px-2 py-0.5 text-sm font-semibold text-text transition-colors duration-150 group-hover:text-accent">
            Change runner · profile
          </span>
        </span>
        <RunnerSprite key={runner.id} charId={runner.id} pose={POSE[hovered] ?? 'idle'} scale={8} className="short:h-[120px]! short:w-[100px]!" />
      </button>

      <AnimatePresence>
        {panel === 'settings' && (
          <SettingsPanel sound={sound} quality={quality as Quality} onSound={onSound} onQuality={onQuality} onClose={() => setPanel('none')} />
        )}
        {panel === 'profile' && <ProfilePanel charId={charId} onCharacter={onCharacter} onClose={() => setPanel('none')} />}
      </AnimatePresence>
    </main>
  )
}

export const args = {
  demo: true,
  quality: 'high',
  sound: true,
  charId: 'ember',
}

export const argTypes = {
  demo: { control: 'boolean' },
  quality: { control: 'radio', options: ['high', 'medium', 'low'] },
  sound: { control: 'boolean' },
  charId: { control: 'select', options: ['ember', 'dash', 'leaf', 'spark', 'mist', 'rush', 'pixie', 'wave'] },
}

type Item = { key: string; label: string; sub?: string; done?: boolean }

const MAIN_ITEMS: Item[] = [
  { key: 'race', label: 'Race', sub: 'Solo, practice or the tutorial' },
  { key: 'online', label: 'Multiplayer', sub: 'Race friends on their own devices' },
  { key: 'endless', label: 'Endless', sub: 'No finish line. Last runner standing.' },
  { key: 'leaderboards', label: 'Leaderboards', sub: 'Your best time on every map' },
  { key: 'credits', label: 'Credits', sub: 'The runners, the maps, the makers' },
]

const RACE_ITEMS: Item[] = [
  { key: 'solo', label: 'Solo race', sub: 'Up to 7 AI rivals, any track, any rules' },
  { key: 'tournament', label: 'Points cup', sub: 'Four maps in a row. Most points takes the cup.' },
  { key: 'practice', label: 'Practice', sub: 'Any map at your pace, no rivals' },
  { key: 'tutorial', label: 'Tutorial', sub: '12 short lessons, from flips to knock-ups' },
  { key: 'back', label: 'Back' },
]

/** How your runner reacts to the highlighted menu item. */
const POSE: Record<string, Pose> = {
  continue: 'ready',
  race: 'ready',
  solo: 'ready',
  tournament: 'victory',
  online: 'victory',
  endless: 'run',
  practice: 'idle',
  tutorial: 'idle',
  back: 'idle',
  leaderboards: 'victory',
  credits: 'idle',
}

function DailyLine({ best, done, onPlay }: { best: number | null; done: boolean; onPlay?: () => void }) {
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
      onClick={() => {
        sfx.switch()
        onPlay?.()
      }}
      className="group flex flex-col gap-0.5 border-t border-surface pt-4 text-left text-sm short:pt-2 short:text-xs"
    >
      <span className="flex min-w-0 items-baseline gap-2">
        <span className="font-display text-lg font-extrabold whitespace-nowrap uppercase italic text-accent transition-colors duration-150 group-hover:text-text">
          Daily run
        </span>
        <span className="min-w-0 truncate text-muted">
          {m.name} · {best ? `best ${formatBestTime(best)}` : 'not run yet'} · new in {h}h {min}m
        </span>
      </span>
      <span className={`flex items-center gap-1.5 ${done ? 'text-success' : 'text-text'}`}>
        {done && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
        Challenge: {challenge.text}
      </span>
    </button>
  )
}

/** Your runner, your record and the tip: one tap away instead of on the menu. */
function ProfilePanel({ charId, onCharacter, onClose }: { charId: string; onCharacter?: (id: string) => void; onClose: () => void }) {
  const [profile] = useState(() => loadProfile())
  const [tip] = useState(() => TIPS[Math.floor(Math.random() * TIPS.length)])
  const runner = getCharacter(charId)
  return (
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2, ease: EASE }}
        className="absolute inset-0 z-20 bg-ink/60"
        onClick={onClose}
      />
      <motion.aside
        initial={{ opacity: 0, x: 32 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: 32 }}
        transition={{ duration: 0.22, ease: EASE }}
        role="dialog"
        aria-label="Your profile"
        className="absolute inset-y-0 right-0 z-30 flex w-full max-w-md flex-col overflow-y-auto bg-bg2 p-6 sm:p-8"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-extrabold uppercase italic">Your runner</h2>
          <button onClick={onClose} aria-label="Close" className="flex h-11 w-11 items-center justify-center text-muted transition-colors duration-150 hover:bg-surface hover:text-text">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 flex items-end gap-4 border-b-2 pb-4" style={{ borderColor: runner.color }}>
          <RunnerSprite key={runner.id} charId={runner.id} pose="ready" scale={5} className="shrink-0" />
          <div className="min-w-0 pb-1">
            <p className="font-display text-5xl leading-none font-black italic" style={{ color: runner.color }}>
              {runner.name}
            </p>
            <p className="mt-1 text-sm font-semibold">{runner.identity}</p>
            <p className="mt-1 text-sm text-muted">{runner.look}</p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-4 gap-2" role="radiogroup" aria-label="Runner">
          {CHARACTERS.map((c) => {
            const on = c.id === charId
            return (
              <button
                key={c.id}
                role="radio"
                aria-checked={on}
                aria-label={c.name}
                onClick={() => {
                  sfx.click()
                  onCharacter?.(c.id)
                }}
                className={`flex flex-col items-center justify-end overflow-hidden border-2 pt-1 transition-[border-color,background-color] duration-150 ${on ? 'border-accent bg-surface' : 'border-transparent bg-bg hover:bg-surface'}`}
              >
                <RunnerSprite charId={c.id} pose={on ? 'run' : 'idle'} scale={2.4} animate={on} />
                <span className="w-full py-0.5 text-center font-display text-xs font-bold italic text-ink" style={{ backgroundColor: c.color }}>
                  {c.name}
                </span>
              </button>
            )
          })}
        </div>
        <OutfitPicker charId={charId} />

        <dl className="mt-8 grid grid-cols-3 gap-4 border-t border-surface pt-5">
          <Stat label="Races" value={profile.stats.races} />
          <Stat label="Wins" value={profile.stats.wins} />
          <Stat label="Best endless" value={`${profile.stats.bestEndless} m`} />
        </dl>

        <p className="mt-8 text-sm text-text">
          <span className="font-semibold text-accent">Tip</span> · {tip}
        </p>
      </motion.aside>
    </>
  )
}

/** Colour variants for your runner, earned by playing. Locked ones say how to earn them. */
function OutfitPicker({ charId }: { charId: string }) {
  const [profile] = useState(() => loadProfile())
  const [worn, setWorn] = useState(() => outfitFor(charId).id)
  useEffect(() => setWorn(outfitFor(charId).id), [charId])
  const [hint, setHint] = useState<string | null>(null)
  // the locked outfit you are closest to, so there is always a next goal
  const next = OUTFITS.filter((o) => !o.unlocked(profile.stats) && o.progress)
    .map((o) => ({ o, f: o.progress!(profile.stats) }))
    .sort((a, b) => b.f[0] / b.f[1] - a.f[0] / a.f[1])[0]
  return (
    <section className="mt-8">
      <h3 className="font-display text-lg font-extrabold uppercase italic">Outfit</h3>
      <div className="mt-2 grid grid-cols-4 gap-2 sm:grid-cols-7">
        {OUTFITS.map((o) => {
          const open = o.unlocked(profile.stats)
          const on = o.id === worn
          return (
            <button
              key={o.id}
              aria-label={open ? o.name : `${o.name}, locked: ${o.unlock}`}
              aria-pressed={on}
              onClick={() => {
                if (!open) {
                  const f = o.progress?.(profile.stats)
                  setHint(`${o.name}: ${o.unlock}${f ? ` · ${Math.min(f[0], f[1])} of ${f[1]}` : ''}`)
                  return
                }
                sfx.click()
                setWorn(o.id)
                setHint(null)
                saveProfile({ outfits: { ...loadProfile().outfits, [charId]: o.id } })
                wearOutfit(charId, o.filter)
              }}
              className={`relative flex flex-col items-center border-2 pt-1 transition-[border-color,background-color] duration-150 ${on ? 'border-accent bg-surface' : 'border-transparent bg-bg hover:bg-surface'}`}
            >
              <span className={open ? '' : 'opacity-30'}>
                <RunnerSprite charId={charId} pose="idle" scale={1.8} animate={false} outfit={o.filter} />
              </span>
              {!open && <Lock className="absolute top-1/3 h-4 w-4 text-text" />}
              <span className={`w-full truncate py-0.5 text-center text-[11px] font-semibold ${open ? 'text-text' : 'text-muted'}`}>{o.name}</span>
            </button>
          )
        })}
      </div>
      {hint ? (
        <p className="mt-2 min-h-4 text-xs text-muted">{hint}</p>
      ) : next ? (
        <div className="mt-3">
          <p className="flex justify-between gap-3 text-xs">
            <span className="text-muted">
              Next: <span className="font-semibold text-text">{next.o.name}</span> · {next.o.unlock}
            </span>
            <span className="font-mono text-muted tabular-nums">
              {Math.min(next.f[0], next.f[1])}/{next.f[1]}
            </span>
          </p>
          <div className="mt-1.5 h-1 bg-bg">
            <div className="h-full bg-accent" style={{ width: `${Math.min(100, (next.f[0] / next.f[1]) * 100)}%` }} />
          </div>
        </div>
      ) : (
        <p className="mt-2 min-h-4 text-xs text-muted">Every outfit unlocked.</p>
      )}
    </section>
  )
}

/** On phones: install to the home screen to play fullscreen, with no turn-sideways prompt. */
function InstallOffer() {
  const [kind, setKind] = useState(installKind)
  const [gone, setGone] = useState(false)
  useEffect(() => onInstallChange(() => setKind(installKind())), [])
  if (!kind || gone) return null
  const dismiss = () => {
    markSeen('install')
    setGone(true)
  }
  return (
    <div role="status" className="mb-4 flex items-center gap-3 border-l-4 border-accent bg-ink/70 py-2 pr-1 pl-3 text-sm short:mb-2 short:text-xs">
      <p className="min-w-0 flex-1 text-text">
        {kind === 'prompt' ? 'Install LUTANGAI to play fullscreen, with no browser bars.' : 'Play fullscreen: tap Share, then Add to Home Screen.'}
      </p>
      {kind === 'prompt' && (
        <button
          onClick={async () => {
            sfx.click()
            if (await promptInstall()) dismiss()
          }}
          className="shrink-0 bg-accent px-3 py-1.5 font-semibold whitespace-nowrap text-ink transition-colors duration-150 hover:bg-text"
        >
          Install
        </button>
      )}
      <button
        onClick={dismiss}
        aria-label="Dismiss"
        className="flex h-8 w-8 shrink-0 items-center justify-center text-muted transition-colors duration-150 hover:text-text"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="font-mono text-lg font-bold">{value}</dd>
    </div>
  )
}

function Key({ children }: { children: React.ReactNode }) {
  return <kbd className="bg-surface px-1.5 py-0.5 font-sans text-[11px] font-semibold text-text">{children}</kbd>
}

