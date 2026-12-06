import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Check, ChevronLeft, ChevronRight, Flag, Heart, ListOrdered, LogOut, Pause, Play, RotateCcw, X } from 'lucide-react'

import { EMOTES, emoteText, getMap, TRACKS } from '../shared/game/data'
import type { Ghost } from '../shared/game/profile'
import { DEFAULT_CONFIG, SKILLS, type GameMode, type RaceConfig } from '../shared/game/race'
import { RaceView, type Hud, type HudRacer, type LiveTick, type Quality, type RaceSummary } from '../shared/game/RaceView'
import { newMatchSeed } from '../shared/game/rng'
import { primaryKey, useSettings } from '../shared/game/settings'
import { useRoom } from '../shared/net/room'
import { ArcadeButton } from '../shared/ui/ArcadeButton'

import { RaceProgress } from './components/RaceProgress'
import { StartSequence } from './components/StartSequence'
import { formatRaceTime, isUpright, ordinal, UPRIGHT_MEDIA } from '../shared/ui/format'

type Props = Partial<typeof args> & {
  config?: RaceConfig
  seed?: number
  /** keep the same seed when restarting (e.g. Daily run) */
  fixedSeed?: boolean
  quality?: Quality
  /** your best run on this track, raced as a see-through runner */
  ghost?: Ghost | null
  /** shown under the map name, e.g. "Daily run" */
  label?: string
  /** the device could not keep up and graphics stepped down */
  onQualityDrop?: (q: Quality) => void
  onFinish?: (s: RaceSummary) => void
  onQuit?: () => void
}

function awayNames(members: { id: string; name: string }[], away: string[]) {
  const names = members.filter((m) => away.includes(m.id)).map((m) => m.name)
  return names.length > 1 ? `${names.length} runners` : (names[0] ?? 'A runner')
}

export default function Race(props: Props) {
  const p = { ...args, ...props }
  const config: RaceConfig = useMemo(
    () =>
      p.config ?? {
        ...DEFAULT_CONFIG,
        mode: p.mode as GameMode,
        mapId: p.mapId,
        characterId: p.characterId,
        aiCount: p.aiCount,
        difficulty: p.difficulty as RaceConfig['difficulty'],
        track: p.track as RaceConfig['track'],
        rules: p.mode === 'endless' ? 'elimination' : p.mode === 'solo' ? (p.rules as RaceConfig['rules']) : 'classic',
        skills: p.skills,
        style: p.style as RaceConfig['style'],
      },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [p.config, p.mode, p.mapId, p.characterId, p.aiCount, p.difficulty, p.track, p.rules, p.skills, p.style],
  )
  const online = !!config.online
  const [seed, setSeed] = useState(() => p.seed ?? newMatchSeed())
  const [runId, setRunId] = useState(0)
  const [paused, setPaused] = useState(() => p.state === 'paused' || (!online && isUpright()))
  const [hud, setHud] = useState<Hud | null>(null)
  const reduce = useReducedMotion()
  const settings = useSettings()
  const room = useRoom()
  const tutorial = config.mode === 'tutorial'
  const map = getMap(config.mode === 'endless' ? 'endless-run' : config.mode === 'tutorial' ? 'first-run' : config.mapId)

  useEffect(() => setPaused(p.state === 'paused' || (!online && isUpright())), [p.state, online])
  useEffect(() => {
    if (p.seed !== undefined) setSeed(p.seed)
  }, [p.seed])

  useEffect(() => {
    if (online || typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia(UPRIGHT_MEDIA)
    if (!mq) return
    const onChange = (e: { matches: boolean }) => {
      if (e.matches) setPaused(true)
    }
    if (mq.matches) setPaused(true)
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [online])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isUpright()) return
      if (e.code === 'Escape' || e.code === 'KeyP') {
        e.preventDefault()
        setPaused((v) => !v)
      }
    }
    const onVis = () => {
      if (document.hidden && !online) setPaused(true)
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [online])

  // knocked out OR finished: watch the others until Final Standings auto-open
  const [watchId, setWatchId] = useState<string | null>(null)
  const [standingsOpen, setStandingsOpen] = useState(false)
  const [outAt, setOutAt] = useState<number | null>(null)
  const rivalsStillRacing =
    !!hud &&
    hud.phase === 'racing' &&
    hud.field.some((r) => !r.isPlayer && !r.eliminated && !r.finished)
  const isOut =
    !!hud &&
    hud.phase === 'racing' &&
    ((!!hud.eliminated && hud.finishedPos === null) ||
      (hud.finishedPos !== null && rivalsStillRacing))
  useEffect(() => {
    if (isOut && outAt === null && hud) setOutAt(hud.time)
    if (!isOut && outAt !== null) {
      setOutAt(null)
      setWatchId(null)
      setStandingsOpen(false)
    }
  }, [isOut, outAt, hud])
  // Spectator controls while KO'd/finished and rivals remain; Final Standings auto via onOver.
  const spectating = isOut
  const bannerDone = spectating && outAt !== null && !!hud && hud.time - outAt > 2.2
  const endRef = useRef<(() => void) | null>(null)

  const restart = () => {
    if (!p.fixedSeed) setSeed(newMatchSeed())
    setRunId((n) => n + 1)
    setHud(null)
    setPaused(false)
  }

  const banner = bannerDone ? null : bannerFor(hud)
  const callout = calloutFor(hud)
  const sprintRef = useRef<(() => void) | null>(null)
  const skillRef = useRef<(() => void) | null>(null)
  const emoteRef = useRef<((i: number) => void) | null>(null)
  // the clock, speed and progress run every frame, straight from the game loop
  const tickers = useRef(new Set<(t: LiveTick) => void>())
  const onTick = useCallback((t: LiveTick) => tickers.current.forEach((f) => f(t)), [])
  const subscribe = useCallback((f: (t: LiveTick) => void) => {
    tickers.current.add(f)
    return () => {
      tickers.current.delete(f)
    }
  }, [])

  return (
    <main className="relative h-screen w-full overflow-hidden bg-ink text-text">
      <RaceView
        key={runId}
        config={config}
        seed={seed}
        paused={paused && !online}
        menuOpen={paused}
        quality={p.quality as Quality}
        ghost={p.ghost ?? null}
        sprintRef={sprintRef}
        skillRef={skillRef}
        emoteRef={emoteRef}
        watchId={watchId}
        endRef={endRef}
        onHud={setHud}
        onTick={onTick}
        onOver={(s) => p.onFinish?.(s)}
        onQualityDrop={p.onQualityDrop}
        className="absolute inset-0"
      />

      {/* HUD: one centred cluster up top (place, time, speed, progress), one callout at a time, sprint at the bottom */}
      <div className={`pointer-events-none absolute inset-0 flex flex-col justify-between p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] transition-opacity duration-150 sm:p-5 sm:pt-[max(1.25rem,env(safe-area-inset-top))] sm:pb-[max(1.25rem,env(safe-area-inset-bottom))] short:p-2.5 short:pt-[max(0.5rem,env(safe-area-inset-top))] short:pb-[max(0.5rem,env(safe-area-inset-bottom))] ${paused ? 'opacity-0' : ''}`}>
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-2 sm:gap-3">
          <div className="flex min-w-0 flex-col items-start gap-2 justify-self-start">
            {hud && hud.lives !== null && hud.phase !== 'lineup' && <Lives lives={hud.lives} max={hud.maxLives} reduce={!!reduce} />}
            {hud && hud.phase !== 'lineup' && !hud.endless && hud.field.length > 1 && !(spectating && standingsOpen) && (
              <LiveTracker key={`${seed}-${runId}`} hud={hud} subscribe={subscribe} reduce={!!reduce} />
            )}
          </div>

          <div className="flex flex-col items-center gap-1.5">
            <HudCluster key={`${seed}-${runId}`} hud={hud} reduce={!!reduce} subscribe={subscribe} />
            <AnimatePresence initial={false}>
              {(!hud || hud.phase === 'countdown' || hud.phase === 'lineup' || hud.time < 3) && (
                <motion.div
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                  className="font-display text-sm font-bold whitespace-nowrap uppercase italic text-text"
                  style={{ textShadow: '1px 1px 0 #11151B' }}
                >
                  {online ? 'Online · ' : p.label ? `${p.label} · ` : ''}
                  {map.name}
                  {config.track !== 'normal' && config.mode !== 'tutorial' && ` · ${TRACKS[config.track].label}`}
                  {config.style === 'gravity' && ' · Classic Gravity'}
                </motion.div>
              )}
            </AnimatePresence>
            {hud && hud.phase === 'racing' && <StatusChip hud={hud} />}
            {/* the link to the host dropped: the race carries on here while it reconnects */}
            {online && room.reconnecting && (
              <div role="status" className="flex items-center gap-2 bg-ink/80 px-3 py-1 text-sm font-semibold whitespace-nowrap text-accent">
                <span className="h-2 w-2 animate-pulse rounded-full bg-accent" />
                Reconnecting to the room…
              </div>
            )}
            {online && !room.reconnecting && room.away.length > 0 && (
              <div role="status" className="bg-ink/80 px-3 py-1 text-sm whitespace-nowrap text-muted">
                {awayNames(room.members, room.away)} dropped out, holding their place
              </div>
            )}
            {online && !room.isHost && room.ping !== null && room.quality && (
              <div
                role="status"
                aria-label={`Connection ${room.quality}, ${room.ping} milliseconds`}
                className={`flex items-center gap-2 bg-ink/80 px-2 py-0.5 font-mono text-xs font-bold whitespace-nowrap tabular-nums ${room.quality === 'good' ? 'text-success' : room.quality === 'fair' ? 'text-accent' : 'text-danger'}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${room.quality === 'good' ? 'bg-success' : room.quality === 'fair' ? 'bg-accent' : 'bg-danger'}`} />
                {room.ping} ms{room.quality === 'poor' ? ' · weak connection' : ''}
              </div>
            )}
          </div>

          <button
            onClick={() => setPaused(true)}
            className="pointer-events-auto flex h-11 w-11 items-center justify-center justify-self-end bg-ink/80 text-text transition-colors duration-150 hover:bg-surface"
            aria-label="Pause"
          >
            <Pause className="h-5 w-5" />
          </button>
        </div>

        {/* one message at a time: the big state, or a quick callout */}
        <div className="relative flex flex-1 flex-col items-center justify-center">
          <AnimatePresence>
            {hud && (hud.phase === 'lineup' || hud.phase === 'countdown' || (hud.phase === 'racing' && hud.time < 0.7)) && (
              <StartSequence key={`start-${seed}`} hud={hud} reduce={!!reduce} />
            )}
          </AnimatePresence>
          <AnimatePresence mode="popLayout">
            {banner ? (
              <motion.div
                key={banner.key}
                initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                className="text-center"
              >
                <div
                  className={`font-display leading-none font-black uppercase italic ${banner.big ? 'text-7xl sm:text-8xl' : 'text-4xl sm:text-5xl'} ${banner.color}`}
                  style={{ textShadow: '4px 4px 0 #11151B', WebkitTextStroke: '1.5px #11151B' }}
                >
                  {banner.text}
                </div>
                {banner.sub && <div className="mt-2 bg-ink/80 px-3 py-1 text-sm font-semibold text-text">{banner.sub}</div>}
              </motion.div>
            ) : callout ? (
              <motion.div
                key={callout.key}
                initial={reduce ? { opacity: 0 } : { opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                transition={{ duration: 0.15, ease: [0.23, 1, 0.32, 1] }}
                className="absolute top-2 sm:top-4"
              >
                <div className={`-skew-x-12 px-4 py-1 ${callout.tone === 'bad' ? 'bg-danger' : callout.tone === 'good' ? 'bg-success' : 'bg-accent'}`}>
                  <span className="font-display block skew-x-12 text-2xl leading-none font-black whitespace-nowrap uppercase italic text-ink sm:text-3xl">
                    {callout.text}
                  </span>
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>

        {spectating && hud && (
          <SpectatorBar
            hud={hud}
            watchId={watchId}
            online={online}
            standingsOpen={standingsOpen}
            onWatch={setWatchId}
            onStandings={() => setStandingsOpen((v) => !v)}
            onResults={undefined}
            onQuit={() => p.onQuit?.()}
          />
        )}

        {/* bottom: lesson or hint, progress, sprint; mirrored for left-handed play */}
        <div className={`flex items-end gap-3 ${settings.leftHanded ? 'flex-row-reverse' : ''}`}>
          <div className={`flex min-w-0 flex-1 flex-col ${settings.leftHanded ? 'items-end' : 'items-start'}`}>
            {hud?.canEmote && !tutorial && config.mode !== 'practice' && (
              <EmoteBar charId={config.characterId} onEmote={(i) => emoteRef.current?.(i)} />
            )}
            {hud?.lesson && hud.phase === 'racing' && !hud.finishedPos && <LessonCard lesson={hud.lesson} reduce={!!reduce} />}
            {hud?.hint && hud.phase === 'racing' && (
              <p className="mb-2 inline-block max-w-full bg-ink/85 px-3 py-1.5 text-sm text-text">
                <span className="font-semibold text-accent">{hud.hint.title}</span> · {hud.hint.text}
              </p>
            )}
            {/* the progress tracker sits along the bottom, out of the way of the track */}
            {hud && !hud.endless && hud.phase !== 'lineup' && <RaceProgress key={seed} hud={hud} subscribe={subscribe} />}
          </div>
          {hud && hud.phase === 'racing' && !hud.finishedPos && !hud.eliminated && (
            <div className={`flex items-end gap-3 ${settings.leftHanded ? 'flex-row-reverse' : ''}`}>
              {hud.skills && hud.unlocked.skill && <SkillButton hud={hud} onCast={() => skillRef.current?.()} />}
              {hud.unlocked.sprint && <SprintButton hud={hud} onSprint={() => sprintRef.current?.()} />}
            </div>
          )}
        </div>
      </div>

      <AnimatePresence>
        {spectating && standingsOpen && hud && <StandingsPanel hud={hud} watchId={watchId} reduce={!!reduce} onWatch={setWatchId} onClose={() => setStandingsOpen(false)} />}
      </AnimatePresence>

      {/* pause */}
      <AnimatePresence>
        {paused && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15, ease: [0.23, 1, 0.32, 1] }}
            className={`absolute inset-0 z-30 flex items-center justify-center p-6 ${online ? 'bg-ink/75' : 'bg-ink/90'}`}
          >
            <motion.div
              initial={reduce ? false : { scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.98, opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
              className="flex w-full max-w-xs flex-col gap-3 short:gap-2"
            >
              <h2 className="font-display mb-2 text-6xl font-black uppercase italic short:mb-0 short:text-4xl">{online ? 'Still racing' : 'Paused'}</h2>
              <ArcadeButton variant="primary" size="lg" onClick={() => setPaused(false)} icon={<Play className="h-5 w-5" />}>
                {online ? 'Back to race' : 'Resume'}
              </ArcadeButton>
              {!online && (
                <ArcadeButton onClick={restart} icon={<RotateCcw className="h-4 w-4" />}>
                  Restart · new track
                </ArcadeButton>
              )}
              <ArcadeButton variant="ghost" onClick={() => p.onQuit?.()} icon={<LogOut className="h-4 w-4" />}>
                {online ? 'Leave race' : 'Quit to menu'}
              </ArcadeButton>
              {online && <p className="mt-2 text-xs text-muted">The race keeps running while this is open.</p>}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  )
}

export const args = {
  state: 'playing',
  mode: 'solo',
  mapId: 'the-crossing',
  characterId: 'ember',
  aiCount: 5,
  difficulty: 'normal',
  track: 'normal',
  rules: 'classic',
  skills: true,
  style: 'arcade',
}

export const argTypes = {
  state: { control: 'radio', options: ['playing', 'paused'] },
  mode: { control: 'select', options: ['solo', 'endless', 'practice', 'tutorial'] },
  mapId: { control: 'select', options: ['first-run', 'the-crossing', 'split-passage', 'broken-grounds', 'final-stretch'] },
  track: { control: 'radio', options: ['easy', 'normal', 'hard', 'insane'] },
  rules: { control: 'radio', options: ['classic', 'knockout', 'chase'] },
  difficulty: { control: 'radio', options: ['easy', 'normal', 'hard', 'expert'] },
  skills: { control: 'boolean' },
  style: { control: 'radio', options: ['arcade', 'gravity'] },
}

/** After a knockout: who you are watching, flick between runners, standings, quit. */
function SpectatorBar({
  hud,
  watchId,
  online,
  standingsOpen,
  onWatch,
  onStandings,
  onResults,
  onQuit,
}: {
  hud: Hud
  watchId: string | null
  online: boolean
  standingsOpen: boolean
  onWatch: (id: string | null) => void
  onStandings: () => void
  /** offline: stop watching and go to results now */
  onResults?: () => void
  onQuit: () => void
}) {
  const table = standingsOf(hud.field)
  const running = table.filter((r) => !r.eliminated && !r.isPlayer)
  // nobody picked, or the pick is out too: the camera is on the leader
  const current = running.find((r) => r.id === watchId) ?? running[0] ?? null
  const at = current ? running.indexOf(current) : -1
  const step = (d: number) => {
    if (!running.length) return
    onWatch(running[(at + d + running.length) % running.length].id)
  }
  const place = current ? table.indexOf(current) + 1 : null
  return (
    <div className="pointer-events-auto mb-3 flex flex-wrap items-center justify-center gap-2 self-center short:mb-1.5">
      <div className="flex items-center bg-ink/85">
        <button
          onClick={() => step(-1)}
          disabled={running.length < 2}
          aria-label="Previous runner"
          className="flex h-11 w-11 items-center justify-center text-text transition-colors duration-150 hover:bg-surface disabled:text-muted disabled:hover:bg-transparent"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <div className="flex min-w-0 flex-col items-center px-2 sm:min-w-[11rem]" aria-live="polite">
          <span className="text-[11px] font-semibold whitespace-nowrap text-muted">{current ? `Watching · ${place}${ordinal(place!)}` : 'Watching'}</span>
          <span className="font-display max-w-[9rem] truncate text-xl leading-none font-black uppercase italic sm:max-w-[12rem]" style={{ color: current?.color }}>
            {current ? current.name : 'Nobody left'}
          </span>
        </div>
        <button
          onClick={() => step(1)}
          disabled={running.length < 2}
          aria-label="Next runner"
          className="flex h-11 w-11 items-center justify-center text-text transition-colors duration-150 hover:bg-surface disabled:text-muted disabled:hover:bg-transparent"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>
      <button
        onClick={onStandings}
        aria-pressed={standingsOpen}
        className={`flex h-11 items-center gap-2 px-4 font-semibold whitespace-nowrap transition-colors duration-150 ${standingsOpen ? 'bg-text text-ink' : 'bg-ink/85 text-text hover:bg-surface'}`}
      >
        <ListOrdered className="h-4 w-4" />
        Standings
      </button>
      {onResults && (
        <button
          onClick={onResults}
          className="flex h-11 items-center gap-2 bg-accent px-4 font-semibold whitespace-nowrap text-ink transition-colors duration-150 hover:bg-text"
        >
          <Flag className="h-4 w-4" />
          See results
        </button>
      )}
      <button
        onClick={onQuit}
        className="flex h-11 items-center gap-2 bg-ink/85 px-4 font-semibold whitespace-nowrap text-text transition-colors duration-150 hover:bg-danger hover:text-ink"
      >
        <LogOut className="h-4 w-4" />
        {online ? 'Leave race' : 'Quit'}
      </button>
    </div>
  )
}

/** Live standings while you watch: tap a runner still going to follow them. */
function StandingsPanel({
  hud,
  watchId,
  reduce,
  onWatch,
  onClose,
}: {
  hud: Hud
  watchId: string | null
  reduce: boolean
  onWatch: (id: string) => void
  onClose: () => void
}) {
  const table = standingsOf(hud.field)
  const running = table.filter((r) => !r.eliminated && !r.isPlayer)
  const watched = running.find((r) => r.id === watchId) ?? running[0]
  return (
    <motion.aside
      initial={reduce ? { opacity: 0 } : { opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0 }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, x: 24 }}
      transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
      className="absolute top-16 right-3 bottom-24 z-10 flex w-[min(20rem,calc(100%-1.5rem))] flex-col bg-ink/95 sm:right-5 short:top-12 short:bottom-20"
      aria-label="Standings"
    >
      <div className="flex items-center justify-between border-b border-surface py-2 pr-1 pl-4">
        <h2 className="font-display text-2xl font-black uppercase italic">Standings</h2>
        <button onClick={onClose} aria-label="Close standings" className="flex h-9 w-9 items-center justify-center text-muted transition-colors duration-150 hover:text-text">
          <X className="h-4 w-4" />
        </button>
      </div>
      <ol className="min-h-0 flex-1 overflow-y-auto">
        {table.map((r, i) => {
          const canWatch = !r.eliminated && !r.isPlayer
          const on = watched?.id === r.id
          return (
            <li key={r.id}>
              <button
                onClick={() => canWatch && onWatch(r.id)}
                disabled={!canWatch}
                className={`grid w-full grid-cols-[1.75rem_0.5rem_minmax(0,1fr)_auto] items-center gap-2.5 px-4 py-2 text-left transition-colors duration-150 ${on ? 'bg-surface' : canWatch ? 'hover:bg-surface/60' : ''}`}
              >
                <span className="font-display text-lg font-black italic tabular-nums text-muted">{i + 1}</span>
                <span className="h-2 w-2 rounded-full" style={{ background: r.color }} />
                <span className={`truncate font-semibold ${r.eliminated ? 'text-muted line-through' : 'text-text'}`}>
                  {r.name}
                  {r.isPlayer && <span className="ml-1.5 text-xs font-bold text-accent no-underline">YOU</span>}
                </span>
                <span className={`text-xs whitespace-nowrap ${r.finished ? 'text-success' : r.eliminated ? 'text-danger' : on ? 'text-accent' : 'text-muted'}`}>
                  {r.finished ? 'Finished' : r.eliminated ? 'Out' : on ? 'Watching' : `${Math.round(r.progress * 100)}%`}
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </motion.aside>
  )
}

/** Finished first (by finish time), then the runners still going by how far along they are, then whoever is out. */
function standingsOf(field: HudRacer[]) {
  const rank = (r: HudRacer) => (r.finished ? 0 : r.eliminated ? 2 : 1)
  return [...field].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.finished && b.finished ? (a.finishTime ?? Infinity) - (b.finishTime ?? Infinity) : 0) ||
      b.progress - a.progress,
  )
}

/** The held knock-up skill. Empty until you run through an orb; Uppercut greys out with nobody in reach. */
function SkillButton({ hud, onCast }: { hud: Hud; onCast: () => void }) {
  const skill = hud.skill
  const live = !!skill && !hud.knockedUp && !hud.dead && (skill === 'quake' || !!hud.skillTarget)
  return (
    <button
      onPointerDown={(e) => {
        e.stopPropagation()
        onCast()
      }}
      disabled={!skill}
      aria-label={skill ? `Use ${SKILLS[skill].name}` : 'No skill held'}
      className={`pointer-events-auto flex h-14 w-28 shrink-0 -skew-x-12 flex-col justify-center gap-0.5 px-3 transition-colors duration-150 sm:w-36 ${
        live ? 'bg-shield text-ink' : skill ? 'bg-ink/80 text-text' : 'bg-ink/60 text-muted'
      }`}
    >
      <span className="flex skew-x-12 items-baseline justify-between gap-2">
        <span className="font-display text-xl leading-none font-black whitespace-nowrap uppercase italic">{skill ? SKILLS[skill].name : 'No skill'}</span>
        <span className="hidden text-[10px] font-bold uppercase sm:inline">{primaryKey('skill')}</span>
      </span>
      <span className="block skew-x-12 truncate text-left text-[11px] font-semibold">
        {hud.knockedUp ? 'Knocked up' : !skill ? 'Grab a blue orb' : skill === 'quake' ? 'Hits all near you' : hud.skillTarget ? `Target: ${hud.skillTarget}` : 'Nobody in reach'}
      </span>
    </button>
  )
}

/**
 * The tutorial's lesson card: where you are, what to do, and a tick once you
 * have done it. Slides in fresh for every lesson.
 */
function LessonCard({ lesson, reduce }: { lesson: NonNullable<Hud['lesson']>; reduce: boolean }) {
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.div
        key={lesson.index}
        initial={reduce ? { opacity: 0 } : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
        transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
        className="mb-2 w-full max-w-md bg-ink/90 px-4 py-3 short:mb-1 short:max-w-sm short:px-3 short:py-1.5"
      >
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="font-display text-xl leading-none font-black uppercase italic text-accent short:text-base">{lesson.title}</h3>
          <span className="font-mono text-xs whitespace-nowrap text-muted tabular-nums">
            {lesson.index + 1} / {lesson.total}
          </span>
        </div>
        <p className="mt-1.5 text-sm text-text short:mt-0.5 short:text-xs short:leading-snug">{lesson.text}</p>
        {lesson.goal && (
          <p className={`mt-2 flex items-center gap-2 text-sm font-semibold short:mt-1 short:text-xs ${lesson.done ? 'text-success' : 'text-muted'}`}>
            <span className={`flex h-4 w-4 shrink-0 items-center justify-center border-2 ${lesson.done ? 'border-success bg-success text-ink' : 'border-muted'}`}>
              {lesson.done && <Check className="h-3 w-3" strokeWidth={4} />}
            </span>
            {lesson.goal}
          </p>
        )}
        {/* lesson progress: one notch per lesson */}
        <div className="mt-2.5 flex gap-1 short:mt-1" aria-hidden>
          {Array.from({ length: lesson.total }, (_, i) => (
            <span key={i} className={`h-1 flex-1 ${i < lesson.index ? 'bg-text' : i === lesson.index ? 'bg-accent' : 'bg-surface'}`} />
          ))}
        </div>
      </motion.div>
    </AnimatePresence>
  )
}

/**
 * The centre of the HUD: your place (it pops when it changes), the clock and your speed
 * in one slanted strip, with the line to the finish right under it.
 */
function HudCluster({ hud, reduce, subscribe }: { hud: Hud | null; reduce: boolean; subscribe: (f: (t: LiveTick) => void) => () => void }) {
  const clockRef = useRef<HTMLSpanElement>(null)
  const speedRef = useRef<HTMLSpanElement>(null)
  const gaugeRef = useRef<HTMLSpanElement>(null)
  const distRef = useRef<HTMLSpanElement>(null)
  const endlessNow = !!hud?.endless
  // written straight to the page every frame: React only draws the starting values
  useEffect(
    () =>
      subscribe((t) => {
        if (clockRef.current) clockRef.current.textContent = formatRaceTime(t.time)
        if (distRef.current) distRef.current.textContent = String(t.distance)
        if (!endlessNow && speedRef.current) speedRef.current.textContent = String(t.kmh)
        if (gaugeRef.current) gaugeRef.current.style.transform = `scaleX(${Math.min(1, t.kmh / 280)})`
      }),
    [subscribe, endlessNow],
  )
  const prev = useRef<number | null>(null)
  const [move, setMove] = useState<'up' | 'down' | null>(null)
  const position = hud?.position ?? 1
  useEffect(() => {
    if (!hud || hud.endless || hud.phase !== 'racing') return
    if (prev.current !== null && position !== prev.current) setMove(position < prev.current ? 'up' : 'down')
    prev.current = position
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position, hud?.phase])
  useEffect(() => {
    if (!move) return
    const t = setTimeout(() => setMove(null), 700)
    return () => clearTimeout(t)
  }, [move, position])
  const endless = !!hud?.endless
  const left = hud ? hud.field.filter((r) => !r.eliminated).length : 0
  const placeTone = move === 'up' ? 'text-success' : move === 'down' ? 'text-danger' : 'text-accent'
  return (
    <div className="flex w-[min(28rem,calc(100vw-13rem))] flex-col items-stretch sm:w-[min(28rem,calc(100vw-15rem))] md:w-[min(30rem,calc(100vw-24rem))] lg:w-[min(30rem,calc(100vw-29rem))]">
      <div className="flex -skew-x-12 items-stretch bg-ink/85">
        {/* place, or distance in Endless */}
        <div className="flex skew-x-12 items-baseline justify-center px-3 py-1 sm:px-4">
          {endless ? (
            <span className="font-display leading-none font-black italic">
              <span ref={distRef} className="text-3xl text-accent tabular-nums sm:text-4xl">0</span>
              <span className="ml-0.5 text-base text-muted">m</span>
            </span>
          ) : (
            <span className="font-display leading-none font-black whitespace-nowrap italic">
              <motion.span
                key={`${position}-${move}`}
                initial={reduce || !move ? false : { scale: 1.3 }}
                animate={{ scale: 1 }}
                transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                className={`inline-block text-3xl transition-colors duration-200 sm:text-4xl ${placeTone}`}
              >
                {position}
              </motion.span>
              <span className={`text-base transition-colors duration-200 ${placeTone}`}>{ordinal(position)}</span>
              <span className="ml-1 text-base text-muted">/ {hud?.racers ?? 0}</span>
            </span>
          )}
        </div>
        <span className="my-2 w-px bg-surface" />
        {/* the clock, the widest and calmest part */}
        <div className="flex min-w-0 flex-1 skew-x-12 items-center justify-center px-3 font-mono text-lg font-bold tabular-nums sm:text-2xl">
          <span ref={clockRef}>00:00.00</span>
        </div>
        <span className="my-2 w-px bg-surface" />
        {/* speed, or runners left in Endless */}
        <div className="flex w-14 skew-x-12 flex-col items-center justify-center px-3 leading-none sm:w-16 sm:px-4">
          {endless ? (
            <span className="font-display text-xl font-black tabular-nums italic sm:text-2xl">{left}</span>
          ) : (
            <span ref={speedRef} className={`font-display text-xl font-black tabular-nums italic sm:text-2xl ${hud?.sprinting || hud?.overdrive ? 'text-accent' : 'text-text'}`}>
              0
            </span>
          )}
          <span className="text-[10px] font-semibold whitespace-nowrap text-muted uppercase">{endless ? 'left' : 'km/h'}</span>
          {!endless && (
            <span className="mt-1 block h-[3px] w-full bg-surface" aria-hidden>
              <span ref={gaugeRef} className={`block h-full origin-left ${hud?.overdrive ? 'bg-danger' : 'bg-accent'}`} style={{ transform: 'scaleX(0)' }} />
            </span>
          )}
        </div>
      </div>
    </div>
  )
}


/**
 * Every runner in race order, live: rows swap the moment someone passes, and the
 * gap to you counts up and down every frame. On a phone on its side, only you
 * and the runners either side of you.
 */
function LiveTracker({ hud, subscribe, reduce }: { hud: Hud; subscribe: (f: (t: LiveTick) => void) => () => void; reduce: boolean }) {
  const [order, setOrder] = useState<string[]>(() => standingsOf(hud.field).map((r) => r.id))
  const orderKey = useRef(order.join())
  const listRef = useRef<HTMLOListElement>(null)
  useEffect(
    () =>
      subscribe((t) => {
        const ids = t.field.map((r) => r.id)
        const key = ids.join()
        if (key !== orderKey.current) {
          orderKey.current = key
          setOrder(ids)
        }
        const list = listRef.current
        if (!list) return
        for (const r of t.field) {
          const el = list.querySelector<HTMLElement>(`[data-gap="${r.id}"]`)
          if (!el) continue
          el.textContent = r.finished ? 'FIN' : r.eliminated ? 'OUT' : r.gap === 0 ? '—' : `${r.gap > 0 ? '+' : '−'}${Math.abs(r.gap)} m`
          el.dataset.tone = r.finished ? 'fin' : r.eliminated ? 'out' : r.gap > 0 ? 'ahead' : 'behind'
        }
      }),
    [subscribe],
  )
  const byId = new Map(hud.field.map((r) => [r.id, r]))
  const meAt = order.findIndex((id) => byId.get(id)?.isPlayer)
  return (
    <ol ref={listRef} className="hidden w-40 bg-ink/80 py-1 md:block lg:w-52" aria-label="Live race order">
      {order.map((id, i) => {
        const r = byId.get(id)
        if (!r) return null
        const near = Math.abs(i - meAt) <= 1
        return (
          <motion.li
            key={id}
            layout={reduce ? false : 'position'}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            className={`grid grid-cols-[1.25rem_0.75rem_minmax(0,1fr)_auto] items-center gap-2 px-2 py-0.5 ${r.isPlayer ? 'bg-accent text-ink' : 'text-text'} ${near ? '' : 'short:hidden'}`}
          >
            <span className={`font-display text-base leading-none font-black italic tabular-nums ${r.isPlayer ? '' : 'text-muted'}`}>{i + 1}</span>
            {/* the same marker the progress tracker draws for this runner */}
            <span className={`h-3 w-3 rounded-full border-2 ${r.isPlayer ? 'border-ink' : 'border-ink/60'}`} style={{ background: r.color }} />
            <span className={`truncate text-xs font-semibold sm:text-sm ${r.eliminated ? 'text-muted line-through' : ''}`}>{r.isPlayer ? 'You' : r.name}</span>
            <span
              data-gap={id}
              className={`font-mono text-[11px] tabular-nums ${r.isPlayer ? 'text-ink' : 'text-muted data-[tone=ahead]:text-danger data-[tone=behind]:text-success data-[tone=fin]:text-accent data-[tone=out]:text-danger'}`}
            >
              {r.isPlayer ? '—' : ''}
            </span>
          </motion.li>
        )
      })}
    </ol>
  )
}

/** The one live status worth watching: the chase wall, the next cut, or your ghost. */
function StatusChip({ hud }: { hud: Hud }) {
  let text: string | null = null
  let tone = 'text-text'
  if (hud.chaseGap !== null) {
    text = `Wall ${hud.chaseGap} m behind`
    tone = hud.chaseGap < 4 ? 'text-danger' : 'text-text'
  } else if (hud.knockIn !== null && !hud.eliminated && hud.finishedPos === null) {
    text = `Last place out in ${Math.ceil(hud.knockIn)}s`
    tone = hud.knockIn < 5 ? 'text-danger' : 'text-text'
  } else if (hud.shielded) {
    text = 'Shielded'
    tone = 'text-shield'
  } else if (hud.ghostGap !== null) {
    text = `Ghost ${hud.ghostGap >= 0 ? '+' : '−'}${Math.abs(hud.ghostGap)} m`
    tone = hud.ghostGap >= 0 ? 'text-success' : 'text-danger'
  }
  if (!text) return null
  return <div className={`bg-ink/80 px-3 py-1 font-mono text-sm font-bold whitespace-nowrap tabular-nums ${tone}`}>{text}</div>
}

/** Your lives, top left. Each wipeout spends one; with none left, the empty hearts pulse red: the next wipeout is a knockout. */
function Lives({ lives, max, reduce }: { lives: number; max: number; reduce: boolean }) {
  return (
    <div className="flex h-11 items-center gap-0.5 self-start justify-self-start bg-ink/80 px-2 sm:gap-1 sm:px-3" role="status" aria-label={`${lives} of ${max} lives left`}>
      {Array.from({ length: max }, (_, i) => {
        const on = i < lives
        const last = lives === 0
        return (
          <motion.span
            key={`${i}-${on}`}
            initial={reduce || on ? false : { scale: 1.4, opacity: 0.4 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.25, ease: [0.23, 1, 0.32, 1] }}
            className={`inline-flex ${last && !reduce ? 'animate-pulse' : ''}`}
          >
            <Heart className={`h-4 w-4 sm:h-5 sm:w-5 ${on ? 'fill-danger text-danger' : last ? 'text-danger' : 'text-surface'}`} strokeWidth={2.5} />
          </motion.span>
        )
      })}
    </div>
  )
}


/** Four emotes: on the start line and once your race is done. Keys 1 to 4. */
function EmoteBar({ charId, onEmote }: { charId: string; onEmote: (i: number) => void }) {
  return (
    <div className="pointer-events-auto mb-2 flex flex-wrap gap-1.5">
      {EMOTES.map((e, i) => (
        <button
          key={e.id}
          onPointerDown={(ev) => {
            ev.stopPropagation()
            onEmote(i)
          }}
          className="flex h-10 items-center gap-2 bg-ink/85 px-3 text-sm font-bold whitespace-nowrap text-text transition-colors duration-150 hover:bg-surface active:bg-accent active:text-ink"
        >
          <span className="hidden font-mono text-[10px] text-muted sm:inline">{i + 1}</span>
          {emoteText(charId, i)}
        </button>
      ))}
    </div>
  )
}

/**
 * Sprint: half the meter buys 1.6s of +25% speed; a full meter fires an
 * Overdrive, 3s of +40%. Perfect flips mid-sprint add time. Shift or D.
 */
function SprintButton({ hud, onSprint }: { hud: Hud; onSprint: () => void }) {
  const ready = hud.sprintReady && hud.phase === 'racing' && !hud.dead
  const od = hud.overdriveReady && ready
  return (
    <button
      onPointerDown={(e) => {
        e.stopPropagation()
        onSprint()
      }}
      disabled={!ready}
      aria-label="Sprint"
      className={`pointer-events-auto flex h-14 w-28 shrink-0 -skew-x-12 flex-col justify-center gap-1.5 px-3 transition-colors duration-150 sm:w-32 ${
        hud.overdrive ? 'bg-danger text-ink' : hud.sprinting ? 'bg-text text-ink' : od ? 'animate-pulse bg-accent text-ink' : ready ? 'bg-accent text-ink' : 'bg-ink/80 text-muted'
      }`}
    >
      <span className="flex skew-x-12 items-baseline justify-between gap-2">
        <span className="font-display text-xl leading-none font-black whitespace-nowrap uppercase italic">
          {hud.overdrive ? 'Max!' : hud.sprinting ? 'Go!' : od ? 'Overdrive' : 'Sprint'}
        </span>
        <span className="hidden text-[10px] font-bold uppercase sm:inline">{primaryKey('sprint')}</span>
      </span>
      <span className="flex skew-x-12 gap-1">
        {[0, 1].map((i) => {
          const f = Math.max(0, Math.min(1, hud.meter * 2 - i))
          return (
            <span key={i} className={`h-1.5 flex-1 ${ready || hud.sprinting ? 'bg-ink/25' : 'bg-surface'}`}>
              <span className={`block h-full ${ready || hud.sprinting ? 'bg-ink' : 'bg-accent'}`} style={{ width: `${f * 100}%` }} />
            </span>
          )
        })}
      </span>
    </button>
  )
}

type Callout = { key: string; text: string; tone: 'accent' | 'good' | 'bad' }

/** Short-lived callouts, highest priority first, so they never stack. */
function calloutFor(hud: Hud | null): Callout | null {
  if (!hud || hud.phase !== 'racing') return null
  const t = hud.time
  const f = hud.flash
  if (f && t - f.at < 1) {
    const key = `f${f.kind}${f.at}`
    if (f.kind === 'overdrive') return { key, text: 'Overdrive', tone: 'accent' }
    if (f.kind === 'sling') return { key, text: 'Slingshot', tone: 'good' }
    if (f.kind === 'bump') return { key, text: `Bumped ${f.name ?? ''}`, tone: 'good' }
    if (f.kind === 'bumped') return { key, text: `${f.name ?? 'Someone'} bumped you`, tone: 'bad' }
    if (f.kind === 'knocked') return { key, text: `${f.name ?? 'Someone'} knocked you up`, tone: 'bad' }
    if (f.kind === 'hit') return { key, text: f.n && f.n > 1 ? `Quake ×${f.n}` : `Launched ${f.name ?? ''}`, tone: 'good' }
    if (f.kind === 'orb' && f.skill) return { key, text: `${SKILLS[f.skill].name} ready`, tone: 'accent' }
    if (f.kind === 'whiff') return { key, text: f.skill === 'quake' ? 'Quake missed' : 'Nobody in reach', tone: 'bad' }
    if (f.kind === 'lesson') return { key, text: 'Nailed it', tone: 'good' }
    if (f.kind === 'gfx') return { key, text: 'Graphics lowered', tone: 'accent' }
  }
  if (hud.danger) return { key: 'danger', text: 'Danger ahead', tone: 'bad' }
  if (f && f.kind === 'chain' && t - f.at < 0.7) return { key: `c${f.at}`, text: 'Chain +0.5s', tone: 'accent' }
  if (hud.knocked && !hud.knocked.you && t - hud.knocked.at < 1.4) return { key: `k${hud.knocked.at}`, text: `${hud.knocked.name} is out`, tone: 'bad' }
  if (t - hud.perfectAt < 0.9) return { key: `p${hud.perfectAt}`, text: `Perfect flip${hud.perfects > 1 ? ` ×${hud.perfects}` : ''}`, tone: 'accent' }
  if (hud.time - hud.checkpointAt < 1) return { key: `cp${hud.checkpointAt}`, text: 'Checkpoint', tone: 'good' }
  if (hud.sprintFinish && hud.finishedPos === null) return { key: 'sf', text: 'Final sprint', tone: 'accent' }
  return null
}

function bannerFor(hud: Hud | null): { key: string; text: string; sub?: string; big?: boolean; color: string } | null {
  if (!hud) return null
  if (hud.phase === 'lineup') return null
  if (hud.photo && hud.finishedPos === null) return { key: 'photo', text: 'Photo finish', big: true, color: 'text-accent' }
  // the lights, the count and GO belong to the start sequence
  if (hud.phase === 'countdown' || (hud.phase === 'racing' && hud.time < 0.7)) return null
  if (hud.finishedPos !== null)
    return { key: 'fin', text: `${hud.finishedPos}${ordinal(hud.finishedPos)} place`, sub: hud.finishedPos === 1 ? 'First across the line' : 'Finished', big: true, color: hud.finishedPos === 1 ? 'text-accent' : 'text-text' }
  if (hud.eliminated && hud.lives === 0) return { key: 'elim', text: 'Knocked out', sub: `All ${hud.maxLives} lives lost`, color: 'text-danger' }
  if (hud.eliminated) {
    const sub = hud.endless
      ? `${hud.distance} m covered`
      : hud.rules === 'knockout'
        ? 'Last place at the cut'
        : hud.rules === 'chase'
          ? 'The wall caught you'
          : undefined
    return { key: 'elim', text: hud.rules === 'knockout' ? 'Knocked out' : hud.rules === 'chase' ? 'Caught' : 'Eliminated', sub, color: 'text-danger' }
  }
  if (hud.dead)
    return {
      key: 'dead',
      text: hud.lives === 0 ? 'No lives left' : 'Respawning',
      sub: hud.lives !== null ? (hud.lives === 0 ? `Next wipeout knocks you out · back in ${hud.respawnIn.toFixed(1)}s` : `${hud.lives} ${hud.lives === 1 ? 'life' : 'lives'} left · back in ${hud.respawnIn.toFixed(1)}s`) : `Back at the last checkpoint in ${hud.respawnIn.toFixed(1)}s`,
      color: 'text-danger',
    }
  return null
}


