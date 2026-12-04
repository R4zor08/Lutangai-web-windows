import React, { useEffect, useState } from 'react'
import { RotateCcw, Ghost, Check, Swords } from 'lucide-react'

import { CUP_RACES, cupOver, type Cup } from '../shared/game/cup'
import { getMap } from '../shared/game/data'
import type { Standing } from '../shared/game/race'
import { ArcadeButton } from '../shared/ui/ArcadeButton'
import { RunnerSprite } from '../shared/ui/RunnerSprite'
import { formatRaceTime, ordinal } from '../shared/ui/format'

import { FinalStandings } from './components/FinalStandings'

type Props = Partial<typeof args> & {
  /** live race results from the game shell (prevents standalone previews from writing personal bests) */
  live?: boolean
  style?: 'arcade' | 'gravity'
  /** an online race: next race starts from the room's lobby */
  online?: boolean
  onRaceAgain?: () => void
  /** rerun this exact track against your best ghost */
  onGhost?: () => void
  /** a points cup in progress or just finished */
  cup?: Cup | null
  /** today's challenge, after a daily run */
  challenge?: { text: string; done: boolean } | null
  /** tutorial: how many lesson goals you completed, and which you missed */
  lessons?: { done: number; total: number; missed: string[] } | null
  /** online: the room's rematch vote */
  rematch?: { votes: number; total: number; voted: boolean; host: boolean } | null
  /** online: why the room is gone (e.g. the host closed it), shown instead of the rematch vote */
  roomNotice?: string | null
  onRematch?: () => void
  onTutorial?: () => void
  onChangeSetup?: () => void
  onMenu?: () => void
}

export default function Results(props: Props) {
  const p = { ...args, ...props }
  const standings = p.standings as Standing[]
  const map = getMap(p.mapId)
  const endless = p.mode === 'endless'
  const tutorial = p.mode === 'tutorial'
  const practice = p.mode === 'practice'
  const me = standings.find((s) => s.isPlayer) ?? standings[0]
  const best = usePersonalBest(!!p.live, p.mode, map.id, `${p.length}.${p.track}.${p.style ?? 'arcade'}`, me, endless)
  const lessons = p.lessons ?? null
  const cup = p.cup ?? null
  const cupDone = !!cup && cupOver(cup)
  const cupPos = cup ? cup.table.findIndex((r) => r.isPlayer) + 1 : 0
  const title = tutorial || practice ? null : raceTitle(me, standings, endless, me.perfects ?? p.perfects)
  const stats = [
    endless ? `${formatRaceTime(p.time)} survived` : me.finished ? formatRaceTime(me.finishTime ?? 0) : 'No finish',
    `${me.perfects ?? p.perfects} perfect flips`,
    `${me.deaths} ${me.deaths === 1 ? 'wipeout' : 'wipeouts'}`,
  ]

  const headline = cupDone
    ? cupPos === 1
      ? 'Cup champion'
      : `${cupPos}${ordinal(cupPos)} in the cup`
    : tutorial
    ? 'Tutorial clear'
    : practice
      ? me.finished
        ? 'Run complete'
        : 'Run over'
      : endless
        ? `${me.distance} m`
        : me.finished
          ? `${me.position}${ordinal(me.position)} place`
          : 'Did not finish'
  const sub = tutorial
    ? lessons && lessons.done === lessons.total
      ? 'Every lesson done. Take it to a real race.'
      : 'You know the basics. Take it to a real race.'
    : endless
      ? `${me.position === 1 ? 'Last runner standing' : `Outlasted ${standings.length - me.position} of ${standings.length - 1} rivals`} on Endless Run${p.online ? ' · online' : ''}`
      : cup
        ? `Points cup · race ${cup.round} of ${CUP_RACES} · ${map.name}${cupDone ? '' : ` · ${me.position}${ordinal(me.position)} place`}`
        : `${map.name}${p.online ? ' · online' : ''}`

  return (
    <main className="flex h-screen w-full flex-col overflow-y-auto bg-bg text-text lg:flex-row lg:overflow-hidden short:flex-row short:overflow-hidden">
      {/* The answer: where you placed */}
      <section className="flex shrink-0 flex-col justify-between gap-10 bg-bg2 p-6 pb-8 sm:p-10 lg:w-[46%] lg:overflow-y-auto short:w-[50%] short:gap-4 short:overflow-y-auto short:p-5">
        <div>
          <p className="font-display text-lg font-bold uppercase italic text-muted short:text-base">{sub}</p>
          <div className="mt-6 flex items-end gap-4 sm:gap-6 short:mt-3 short:gap-3">
            <RunnerSprite charId={me.charId} pose={me.position === 1 || tutorial ? 'victory' : 'idle'} scale={6} className="shrink-0 short:h-[96px]! short:w-[80px]!" />
            <h1
              className={`font-display min-w-0 text-6xl leading-[0.85] font-black uppercase italic break-words sm:text-8xl short:text-6xl ${(cupDone ? cupPos === 1 : me.position === 1 && (me.finished || endless)) ? 'text-accent' : 'text-text'}`}
            >
              {headline}
            </h1>
          </div>
          {title && (
            <p className="clip-angle font-display mt-6 short:mt-3 short:text-lg inline-block bg-text px-4 py-1 text-xl font-extrabold uppercase italic text-ink">{title}</p>
          )}
          <p className="mt-5 font-mono text-base text-text tabular-nums sm:text-lg short:mt-3 short:text-sm">{stats.join('  ·  ')}</p>
          {p.challenge && (
            <p className={`mt-2 text-sm font-semibold ${p.challenge.done ? 'text-success' : 'text-muted'}`}>
              {p.challenge.done ? 'Daily challenge done' : 'Daily challenge not done yet'} · {p.challenge.text}
            </p>
          )}
          {(best.isNew || best.value || p.newGhost) && (
            <p className="mt-2 text-sm text-muted">
              {best.isNew ? (
                <span className="font-semibold text-accent">New personal best{best.delta ? ` · ${best.delta} better` : ''}</span>
              ) : best.value ? (
                <>
                  Personal best {best.value}
                  {best.delta && <span className="text-text"> · {best.delta} off it</span>}
                </>
              ) : null}
              {p.newGhost && `${best.isNew || best.value ? ' · ' : ''}Saved as your ghost`}
            </p>
          )}
          {tutorial && lessons && (
            <div className="mt-5 short:mt-3">
              <p className="font-mono text-sm text-text tabular-nums">
                {lessons.done} of {lessons.total} lesson goals done
              </p>
              {lessons.missed.length > 0 && (
                <p className="mt-1 text-sm text-muted">
                  Worth another go: <span className="text-text">{lessons.missed.join(', ')}</span>
                </p>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-4 short:gap-1">
          {p.online && p.roomNotice && (
            <p role="alert" className="border-l-4 border-danger bg-bg px-3 py-2 text-sm text-text">
              {p.roomNotice}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3 short:gap-2">
            {p.online && p.rematch ? (
              <>
                <ArcadeButton
                  variant="primary"
                  size="lg"
                  disabled={p.rematch.voted}
                  onClick={p.onRematch}
                  icon={p.rematch.voted ? <Check className="h-5 w-5" /> : <Swords className="h-5 w-5" />}
                >
                  {p.rematch.voted ? `Ready ${p.rematch.votes}/${p.rematch.total}` : 'Rematch'}
                </ArcadeButton>
                <ArcadeButton onClick={p.onRaceAgain}>Back to room</ArcadeButton>
              </>
            ) : (
              <ArcadeButton variant="primary" size="lg" onClick={p.onRaceAgain} icon={<RotateCcw className="h-5 w-5" />}>
                {p.online ? 'Back to room' : cup ? (cupDone ? 'New cup' : 'Next race') : tutorial ? 'Play again' : 'Race again'}
              </ArcadeButton>
            )}
            {cup && !cupDone && <span className="text-sm text-muted">Up next: {getMap(cup.maps[cup.round]).name}</span>}
            {p.hasGhost && !p.online && !tutorial && !endless && !cup && (
              <ArcadeButton onClick={p.onGhost} icon={<Ghost className="h-4 w-4" />}>
                Race your ghost
              </ArcadeButton>
            )}
          </div>
          <div className="flex gap-6 text-sm font-semibold">
            {!tutorial && !p.online && !cup && (
              <button onClick={p.onChangeSetup} className="py-2 text-muted underline-offset-4 transition-colors duration-150 hover:text-text hover:underline">
                Change setup
              </button>
            )}
            <button onClick={p.onMenu} className="py-2 text-muted underline-offset-4 transition-colors duration-150 hover:text-text hover:underline">
              {p.online ? 'Leave room' : cup && !cupDone ? 'Quit the cup' : 'Main menu'}
            </button>
          </div>
        </div>
      </section>

      {/* The field */}
      <section className="min-w-0 flex-1 p-6 sm:p-10 lg:overflow-y-auto short:overflow-y-auto short:p-5">
        {cup && (
          <div className="mb-10 short:mb-6">
            <h2 className="font-display mb-4 text-2xl font-bold uppercase italic">
              {cupDone ? 'Final cup table' : `Cup table · after race ${cup.round} of ${CUP_RACES}`}
            </h2>
            <ol className="flex flex-col">
              {cup.table.map((r, i) => (
                <li key={r.id} className={`grid grid-cols-[2.5rem_2.5rem_minmax(0,1fr)_auto_auto] items-center gap-3 border-b border-surface py-2.5 ${r.isPlayer ? 'bg-surface/60' : ''}`}>
                  <span className={`font-display pl-2 text-3xl font-black italic ${i === 0 ? 'text-accent' : i <= 2 ? 'text-text' : 'text-muted'}`}>{i + 1}</span>
                  <RunnerSprite charId={r.charId} pose={cupDone && i === 0 ? 'victory' : 'idle'} scale={2} animate={cupDone && i === 0} />
                  <span className="truncate font-semibold">
                    {r.name}
                    {r.isPlayer && <span className="ml-2 text-xs font-bold text-accent">YOU</span>}
                  </span>
                  <span className="font-mono text-sm text-muted">+{r.gained}</span>
                  <span className="w-12 pr-3 text-right font-mono text-lg font-bold tabular-nums">{r.points}</span>
                </li>
              ))}
            </ol>
          </div>
        )}
        <div className="mx-auto w-full max-w-xl">
          <FinalStandings standings={standings} endless={endless} title={endless ? 'Survival order' : cup ? 'This race' : 'Final standings'} />
        </div>
      </section>
    </main>
  )
}

export const args = {
  mode: 'solo',
  mapId: 'the-crossing',
  length: 'standard',
  track: 'normal',
  time: 84.62,
  perfects: 6,
  newGhost: true,
  hasGhost: true,
  standings: [
    { id: 'ai-2', name: 'Tala', charId: 'dash', isPlayer: false, isAI: true, position: 1, finished: true, finishTime: 81.37, eliminated: false, distance: 497, switches: 64, deaths: 0, points: 0 },
    { id: 'you', name: 'Runner', charId: 'ember', isPlayer: true, isAI: false, position: 2, finished: true, finishTime: 84.62, eliminated: false, distance: 497, switches: 71, deaths: 1, points: 0 },
    { id: 'ai-0', name: 'Kidlat', charId: 'leaf', isPlayer: false, isAI: true, position: 3, finished: true, finishTime: 86.05, eliminated: false, distance: 497, switches: 69, deaths: 1, points: 0 },
    { id: 'ai-4', name: 'Alon', charId: 'mist', isPlayer: false, isAI: true, position: 4, finished: true, finishTime: 90.41, eliminated: false, distance: 497, switches: 75, deaths: 2, points: 0 },
    { id: 'ai-1', name: 'Bolt', charId: 'spark', isPlayer: false, isAI: true, position: 5, finished: true, finishTime: 95.88, eliminated: false, distance: 497, switches: 80, deaths: 3, points: 0 },
    { id: 'ai-3', name: 'Ulan', charId: 'rush', isPlayer: false, isAI: true, position: 6, finished: false, finishTime: null, eliminated: false, distance: 412, switches: 58, deaths: 5, points: 0 },
  ],
}

export const argTypes = {
  mode: { control: 'select', options: ['solo', 'endless', 'practice', 'tutorial'] },
  mapId: { control: 'select', options: ['first-run', 'the-crossing', 'split-passage', 'broken-grounds', 'final-stretch'] },
  time: { control: 'number' },
  newGhost: { control: 'boolean' },
  hasGhost: { control: 'boolean' },
}

/** One title that sums up how the race went, or none. */
function raceTitle(me: Standing, all: Standing[], endless: boolean, perfects: number): string | null {
  const won = me.position === 1 && (me.finished || endless) && all.length > 1
  const rival = all.find((s) => s.position === (me.position === 1 ? 2 : 1))
  const gap = me.finished && rival?.finished ? Math.abs((me.finishTime ?? 0) - (rival.finishTime ?? 0)) : Infinity
  if (gap < 0.5) return won ? 'Photo finish' : 'Beaten at the line'
  if (won && gap > 5) return 'Runaway win'
  if ((me.finished || endless) && me.deaths === 0) return 'Never wiped out'
  if (perfects >= 5) return 'Perfect flipper'
  if (won) return 'Winner'
  return null
}

/**
 * Stores the best time (races) or distance (endless) per map, length and track
 * in localStorage, and how far this run was from it.
 */
function usePersonalBest(live: boolean, mode: string, mapId: string, variant: string, me: Standing, endless: boolean) {
  const [state, setState] = useState<{ isNew: boolean; value: string | null; delta: string | null }>({ isNew: false, value: null, delta: null })
  useEffect(() => {
    if (!live || mode === 'tutorial' || mode === 'practice') return
    const key = endless ? `lutangai.best.${mapId}` : `lutangai.best.${mapId}.${variant}`
    let prev: number | null = null
    try {
      const raw = localStorage.getItem(key)
      prev = raw === null ? null : Number(raw)
    } catch {}
    const score = endless ? me.distance : me.finished ? me.finishTime : null
    const better = score !== null && (prev === null || (endless ? score > prev : score < prev))
    if (better && score !== null) {
      try {
        localStorage.setItem(key, String(score))
      } catch {}
    }
    const shown = better ? score : prev
    const diff = score !== null && prev !== null ? Math.abs(score - prev) : null
    const delta = diff === null || diff === 0 ? null : endless ? `${diff} m` : `${diff.toFixed(2)}s`
    setState({ isNew: better && prev !== null, value: shown === null ? null : endless ? `${shown} m` : formatRaceTime(shown), delta })
  }, [live, mode, mapId, variant, me.distance, me.finishTime, me.finished, endless])
  return state
}


