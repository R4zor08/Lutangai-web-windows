import React, { useMemo, useState } from 'react'
import { ArrowLeft } from 'lucide-react'

import { getCharacter, RACE_MAPS, TRACKS, type TrackLevel } from '../shared/game/data'
import { getGhost, getPersonalBest, loadProfile, today } from '../shared/game/profile'
import type { RaceLength } from '../shared/game/race'
import { sfx } from '../shared/game/audio'
import { MapThumb } from '../shared/ui/MapThumb'
import { RunnerSprite } from '../shared/ui/RunnerSprite'
import { formatRaceTime } from '../shared/ui/format'

type Props = Partial<typeof args> & { live?: boolean; onBack?: () => void }

/**
 * Your best time on every map, for one track level and race length at a time, with the
 * runner who set it, and your all-time records beside them. Read from this device.
 */
export default function Leaderboards(props: Props) {
  const { data, track: track0, length: length0, live, onBack } = { ...args, ...props }
  const [track, setTrack] = useState(track0 as TrackLevel)
  const [length, setLength] = useState(length0 as RaceLength)
  const board = useMemo(() => readBoard(live ? 'live' : data, track, length), [live, data, track, length])
  const set = board.rows.filter((r) => r.time !== null).length

  return (
    <main className="flex h-screen w-full flex-col overflow-hidden bg-bg text-text">
      <header className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-surface px-4 py-3 sm:px-6 short:py-2">
        <button
          onClick={() => {
            sfx.click()
            onBack?.()
          }}
          aria-label="Back to menu"
          className="flex h-10 w-10 items-center justify-center bg-surface transition-colors duration-150 hover:bg-surface-hi"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="font-display mr-auto text-3xl leading-none font-black uppercase italic sm:text-4xl short:text-2xl">Leaderboards</h1>
        <Tabs label="Track" value={track} onChange={(v) => setTrack(v as TrackLevel)} options={(Object.keys(TRACKS) as TrackLevel[]).map((k) => ({ value: k, label: TRACKS[k].label }))} />
        <Tabs label="Length" value={length} onChange={(v) => setLength(v as RaceLength)} options={LENGTHS} />
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_18rem] lg:overflow-hidden">
        {/* the board: one row per map, the time is what you came for */}
        <section className="min-w-0 px-4 py-4 sm:px-6 lg:overflow-y-auto short:py-2" aria-label="Best times">
          <p className="mb-3 text-sm text-muted short:mb-2">
            {set === 0 ? 'No times yet on this track and length. Finish a solo race to set one.' : `${set} of ${board.rows.length} maps have a time on ${TRACKS[track].label} · ${LENGTHS.find((l) => l.value === length)?.label}.`}
          </p>
          <ol className="divide-y divide-surface">
            {board.rows.map((r) => (
              <li key={r.mapId} className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-3 py-2.5 sm:grid-cols-[7rem_minmax(0,1fr)_auto_auto] sm:gap-5 short:py-1.5">
                <MapThumb mapId={r.mapId} className="w-full" />
                <div className="min-w-0">
                  <p className="font-display truncate text-xl leading-none font-black uppercase italic sm:text-2xl">{r.name}</p>
                  <p className="mt-1 text-xs text-muted">
                    {r.num} · {r.tier}
                  </p>
                </div>
                <div className="hidden items-center gap-2 sm:flex">
                  {r.charId ? (
                    <>
                      <RunnerSprite charId={r.charId} pose="idle" scale={1.4} animate={false} />
                      <span className="font-display text-sm font-black italic" style={{ color: getCharacter(r.charId).color }}>
                        {getCharacter(r.charId).name}
                      </span>
                    </>
                  ) : null}
                </div>
                <p className={`text-right font-mono text-lg font-bold tabular-nums sm:text-2xl ${r.time === null ? 'text-muted' : 'text-text'}`}>
                  {r.time === null ? '—' : formatRaceTime(r.time)}
                </p>
              </li>
            ))}
          </ol>
        </section>

        {/* records: secondary, so smaller and quieter */}
        <aside className="border-t border-surface bg-bg2 px-4 py-4 sm:px-6 lg:overflow-y-auto lg:border-t-0 lg:border-l short:py-2" aria-label="Records">
          <h2 className="font-display text-xl font-black uppercase italic">Records</h2>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 lg:grid-cols-1">
            {board.records.map((s) => (
              <div key={s.label} className="flex items-baseline justify-between gap-3 lg:border-b lg:border-surface lg:pb-2">
                <dt className="text-sm text-muted">{s.label}</dt>
                <dd className="font-mono text-base font-bold tabular-nums">{s.value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-5 text-xs leading-relaxed text-muted">Times are kept on this device. Each one is also your ghost: race it from the results screen.</p>
        </aside>
      </div>
    </main>
  )
}

export const args = {
  data: 'sample',
  track: 'normal',
  length: 'standard',
}

export const argTypes = {
  data: { control: 'radio', options: ['sample', 'empty'] },
  track: { control: 'radio', options: ['easy', 'normal', 'hard', 'insane'] },
  length: { control: 'radio', options: ['short', 'standard', 'long'] },
}

const LENGTHS = [
  { value: 'short', label: 'Short' },
  { value: 'standard', label: 'Standard' },
  { value: 'long', label: 'Long' },
]

function Tabs({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <div className="flex gap-1 bg-bg2 p-1" role="radiogroup" aria-label={label}>
      {options.map((o) => {
        const on = o.value === value
        return (
          <button
            key={o.value}
            role="radio"
            aria-checked={on}
            onClick={() => {
              sfx.click()
              onChange(o.value)
            }}
            className={`h-8 px-3 text-sm font-semibold whitespace-nowrap transition-colors duration-150 ${on ? 'bg-accent text-ink' : 'text-muted hover:text-text'}`}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

type Row = { mapId: string; name: string; num: string; tier: string; time: number | null; charId: string | null }

/** Sample times so the screen reads on its own; the game passes `live` and reads the profile. */
const SAMPLE: Record<string, [number, string]> = {
  'first-run': [52.41, 'ember'],
  'the-crossing': [84.62, 'dash'],
  'split-passage': [101.08, 'ember'],
  'broken-grounds': [127.9, 'mist'],
}

function readBoard(source: string, track: TrackLevel, length: RaceLength) {
  const p = source === 'live' ? loadProfile() : null
  const rows: Row[] = RACE_MAPS.map((m) => {
    let time: number | null = null
    let charId: string | null = null
    if (p) {
      const pb = getPersonalBest(m.id, length, track)
      const g = getGhost(m.id, length, track)
      if (pb) {
        time = pb.time
        charId = pb.charId
      } else if (g) {
        time = g.time
        charId = g.charId
      }
    } else if (source === 'sample' && SAMPLE[m.id]) {
      const scale = length === 'short' ? 0.5 : length === 'long' ? 1.5 : 1
      time = SAMPLE[m.id][0] * scale * (track === 'easy' ? 1.06 : track === 'hard' ? 0.95 : track === 'insane' ? 0.9 : 1)
      charId = SAMPLE[m.id][1]
    }
    return { mapId: m.id, name: m.name, num: m.num, tier: m.difficulty, time, charId }
  })
  const stats = p?.stats ?? (source === 'sample' ? { races: 48, wins: 9, bestEndless: 1834, perfects: 212, cupWins: 1, podiums: 21 } : { races: 0, wins: 0, bestEndless: 0, perfects: 0, cupWins: 0, podiums: 0 })
  const daily = p ? (p.daily.date === today() ? p.daily.best : null) : source === 'sample' ? 91.27 : null
  const records = [
    { label: 'Endless best', value: stats.bestEndless ? `${Math.round(stats.bestEndless)} m` : '—' },
    { label: 'Daily run today', value: daily !== null ? formatRaceTime(daily) : '—' },
    { label: 'Wins', value: String(stats.wins) },
    { label: 'Podiums', value: String(stats.podiums) },
    { label: 'Cups won', value: String(stats.cupWins) },
    { label: 'Perfect flips', value: String(stats.perfects) },
    { label: 'Races run', value: String(stats.races) },
  ]
  return { rows, records }
}
