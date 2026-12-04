import React, { useState } from 'react'
import { ArrowLeft, Minus, Plus, Shuffle } from 'lucide-react'

import { CHARACTERS, getCharacter, getMap, MAPS, RACE_MAPS, TRACKS, type Difficulty, type MapDef, type TrackLevel } from '../shared/game/data'
import { DEFAULT_CONFIG, KNOCK_EVERY, RACE_STYLES, type GameMode, type RaceConfig, type RaceLength, type RaceStyle, type RuleSet } from '../shared/game/race'
import { sfx } from '../shared/game/audio'
import { difficultyCurve } from '../shared/game/level'
import { CUP_RACES, newCup } from '../shared/game/cup'
import { newMatchSeed } from '../shared/game/rng'
import { TOURNAMENT_POINTS } from '../shared/game/data'
import { ArcadeButton } from '../shared/ui/ArcadeButton'
import { MapThumb } from '../shared/ui/MapThumb'
import { RunnerSprite } from '../shared/ui/RunnerSprite'
import { StepButton } from '../shared/ui/StepButton'

type Props = Partial<typeof args> & {
  onStart?: (config: RaceConfig) => void
  onBack?: () => void
}

export default function RaceSetup(props: Props) {
  const p = { ...args, ...props }
  const mode = p.mode as GameMode
  const endless = mode === 'endless'
  const practice = mode === 'practice'
  const tournament = mode === 'tournament'
  // a points cup: four maps drawn from one seed, reshuffled on request
  const [cupSeed, setCupSeed] = useState(() => newMatchSeed())
  const cupMaps = tournament ? newCup(cupSeed).maps : []
  const [nickname, setNickname] = useState(p.nickname)
  const [characterId, setCharacterId] = useState(p.characterId)
  const [mapId, setMapId] = useState(endless ? 'endless-run' : getMap(p.mapId).endless ? 'first-run' : p.mapId)
  const [aiCount, setAiCount] = useState(p.aiCount)
  const [difficulty, setDifficulty] = useState(p.difficulty as Difficulty)
  const [length, setLength] = useState(p.length as RaceLength)
  const [track, setTrack] = useState(p.track as TrackLevel)
  const [rules, setRules] = useState(p.rules as RuleSet)
  const [style, setStyle] = useState(p.style as RaceStyle)
  const [practiceSpeed, setPracticeSpeed] = useState(1)
  const [invincible, setInvincible] = useState(false)
  const map = getMap(endless ? 'endless-run' : tournament ? cupMaps[0] : mapId)
  const runner = getCharacter(characterId)
  const maps = endless ? MAPS.filter((m) => m.endless) : RACE_MAPS

  const start = () =>
    p.onStart?.({
      ...DEFAULT_CONFIG,
      mode,
      nickname: nickname.trim().slice(0, 12) || 'Runner',
      characterId,
      mapId: map.id,
      aiCount: practice ? 0 : aiCount,
      difficulty,
      length,
      practiceSpeed,
      invincible,
      track,
      style,
      skills: style === 'arcade',
      rules: endless ? 'elimination' : practice || tournament ? 'classic' : rules,
      // the cup's maps and rival names all come from this seed
      ...(tournament ? { nameSeed: cupSeed } : {}),
    })

  return (
    <main className="flex h-screen w-full flex-col overflow-hidden bg-bg text-text">
      <header className="flex shrink-0 items-center gap-4 border-b border-surface px-4 py-3 sm:px-8 short:py-1.5">
        <button
          onClick={() => {
            sfx.click()
            p.onBack?.()
          }}
          className="flex h-10 w-10 items-center justify-center text-muted transition-colors duration-150 hover:bg-bg2 hover:text-text"
          aria-label="Back to main menu"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="font-display text-3xl font-extrabold whitespace-nowrap uppercase italic short:text-2xl">{TITLES[mode]}</h1>
        <label className="ml-auto flex items-center gap-3">
          <span className="hidden text-sm text-muted sm:inline">Nickname</span>
          <input
            value={nickname}
            maxLength={12}
            onChange={(e) => setNickname(e.target.value)}
            className="h-10 w-36 border border-surface bg-bg2 px-3 font-semibold text-text outline-none focus:border-accent sm:w-44"
          />
        </label>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[minmax(0,1.5fr)_minmax(340px,1fr)] lg:overflow-hidden short:grid-cols-[minmax(0,1fr)_minmax(280px,1fr)] short:overflow-hidden">
        {/* Map: the decision that shapes the race */}
        {tournament ? (
          <CupMaps maps={cupMaps} onShuffle={() => setCupSeed(newMatchSeed())} />
        ) : (
        <section className="flex min-h-0 flex-col gap-4 p-4 sm:p-8 lg:overflow-y-auto short:gap-3 short:overflow-y-auto short:p-4">
          <div className="relative shrink-0 overflow-hidden border-2 border-ink">
            <MapThumb mapId={map.id} />
            <div className="absolute top-0 left-0 bg-ink/85 px-4 py-2">
              <span className="font-mono text-sm text-accent">MAP {map.num}</span>
            </div>
          </div>
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
            <div className="min-w-0">
              <h2 className="font-display text-5xl leading-none font-black uppercase italic short:text-3xl">{map.name}</h2>
              <p className="mt-2 max-w-xl text-muted short:mt-1 short:text-sm">{map.blurb}</p>
            </div>
            <dl className="flex gap-6 text-sm">
              <div>
                <dt className="text-muted">Difficulty</dt>
                <dd className={`font-semibold ${DIFF_COLOR[map.difficulty]}`}>{map.difficulty}</dd>
              </div>
              <div>
                <dt className="text-muted">Watch for</dt>
                <dd className="font-semibold">{map.obstacles.join(' · ')}</dd>
              </div>
            </dl>
          </div>
          <DifficultyGraph map={map} track={track} />
          {maps.length > 1 && (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5" role="radiogroup" aria-label="Map">
              {maps.map((m) => {
                const on = m.id === map.id
                return (
                  <button
                    key={m.id}
                    role="radio"
                    aria-checked={on}
                    onClick={() => {
                      sfx.click()
                      setMapId(m.id)
                    }}
                    className={`group relative overflow-hidden border-2 text-left transition-[border-color,opacity] duration-150 ${on ? 'border-accent' : 'border-transparent opacity-70 hover:opacity-100'}`}
                  >
                    <MapThumb mapId={m.id} />
                    <span className="absolute inset-x-0 bottom-0 truncate bg-ink/85 px-2 py-1 font-display text-sm font-bold uppercase italic">
                      <span className="text-accent">{m.num}</span> {m.name}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </section>
        )}

        {/* Runner and rules */}
        <aside className="flex min-h-0 flex-col gap-7 border-surface bg-bg2 p-4 sm:p-8 lg:overflow-y-auto lg:border-l short:gap-4 short:overflow-y-auto short:border-l short:p-4 short:pb-0">
          <div>
            <h3 className="mb-3 font-display text-xl font-bold uppercase italic short:mb-1.5 short:text-lg">Runner</h3>
            <div className="mb-3 flex items-end gap-4 border-b-2 pb-3" style={{ borderColor: runner.color }}>
              <RunnerSprite key={runner.id} charId={runner.id} pose="ready" scale={4} className="shrink-0 short:h-[60px]! short:w-[50px]!" />
              <div className="min-w-0 pb-1">
                <p className="font-display text-4xl leading-none font-black uppercase italic short:text-3xl" style={{ color: runner.color }}>
                  {runner.name}
                </p>
                <p className="mt-1 text-sm font-semibold text-text">{runner.identity}</p>
                <p className="mt-1 text-sm text-muted short:hidden">{runner.look}</p>
              </div>
            </div>
            <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Runner">
              {CHARACTERS.map((c) => {
                const on = c.id === characterId
                return (
                  <button
                    key={c.id}
                    role="radio"
                    aria-checked={on}
                    aria-label={c.name}
                    onClick={() => {
                      sfx.click()
                      setCharacterId(c.id)
                    }}
                    className={`flex flex-col items-center justify-end overflow-hidden border-2 pt-1 transition-[border-color,background-color] duration-150 ${on ? 'border-accent bg-surface' : 'border-transparent bg-bg hover:bg-surface'}`}
                  >
                    <RunnerSprite charId={c.id} pose={on ? 'run' : 'idle'} scale={2.6} animate={on} className="short:h-[48px]! short:w-[40px]!" />
                    <span className="w-full py-0.5 text-center font-display text-xs font-bold italic text-ink" style={{ backgroundColor: c.color }}>
                      {c.name}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          <Field label="Race style" hint={RACE_STYLES[style].text}>
            <Segmented
              value={style}
              onChange={(v) => setStyle(v as RaceStyle)}
              options={[
                { value: 'gravity', label: RACE_STYLES.gravity.label },
                { value: 'arcade', label: RACE_STYLES.arcade.label },
              ]}
            />
          </Field>

          <Field label="Track" hint={TRACKS[track].hint}>
            <Segmented
              value={track}
              onChange={(v) => setTrack(v as TrackLevel)}
              options={(['easy', 'normal', 'hard', 'insane'] as TrackLevel[]).map((t) => ({ value: t, label: TRACKS[t].label }))}
              danger="insane"
            />
          </Field>

          {!endless && !practice && !tournament && (
            <Field label="Win by" hint={RULE_HINT[rules] ?? RULE_HINT.classic}>
              <Segmented
                value={rules}
                onChange={(v) => setRules(v as RuleSet)}
                options={[
                  { value: 'classic', label: 'First to finish' },
                  { value: 'knockout', label: 'Knockout' },
                  { value: 'chase', label: 'Chase' },
                ]}
              />
            </Field>
          )}

          {practice ? (
            <>
              <Field label="Track speed">
                <Segmented
                  value={String(practiceSpeed)}
                  onChange={(v) => setPracticeSpeed(Number(v))}
                  options={[
                    { value: '0.6', label: '60%' },
                    { value: '0.8', label: '80%' },
                    { value: '1', label: 'Full' },
                  ]}
                />
              </Field>
              <Field label="Spikes" hint={invincible ? 'Spikes cannot hurt you. Falls still reset you.' : 'Spikes reset you to the last checkpoint.'}>
                <Segmented
                  value={invincible ? 'off' : 'on'}
                  onChange={(v) => setInvincible(v === 'off')}
                  options={[
                    { value: 'on', label: 'Deadly' },
                    { value: 'off', label: 'Harmless' },
                  ]}
                />
              </Field>
            </>
          ) : (
            <>
              <Field label="AI rivals" hint={`${aiCount + 1} runners on the track`}>
                <div className="flex items-center gap-3">
                  <StepButton label="Fewer rivals" disabled={aiCount <= 1} onClick={() => setAiCount(aiCount - 1)}>
                    <Minus className="h-4 w-4" />
                  </StepButton>
                  <div className="flex flex-1 items-center gap-1.5">
                    {Array.from({ length: 7 }, (_, i) => (
                      <span key={i} className={`h-3 flex-1 -skew-x-12 transition-colors duration-150 ${i < aiCount ? 'bg-text' : 'bg-surface'}`} />
                    ))}
                  </div>
                  <span className="w-5 text-center font-mono text-lg font-bold">{aiCount}</span>
                  <StepButton label="More rivals" disabled={aiCount >= 7} onClick={() => setAiCount(aiCount + 1)}>
                    <Plus className="h-4 w-4" />
                  </StepButton>
                </div>
              </Field>
              <Field label="AI skill" hint={SKILL_HINT[difficulty]}>
                <Segmented
                  value={difficulty}
                  onChange={(v) => setDifficulty(v as Difficulty)}
                  options={[
                    { value: 'easy', label: 'Easy' },
                    { value: 'normal', label: 'Normal' },
                    { value: 'hard', label: 'Hard' },
                    { value: 'expert', label: 'Expert' },
                  ]}
                />
              </Field>
              {!endless && (
                <Field label="Race length">
                  <Segmented
                    value={length}
                    onChange={(v) => setLength(v as RaceLength)}
                    options={[
                      { value: 'short', label: 'Short' },
                      { value: 'standard', label: 'Standard' },
                      { value: 'long', label: 'Long' },
                    ]}
                  />
                </Field>
              )}
            </>
          )}

          {/* on a phone held sideways the start button stays in reach while the options scroll */}
          <div className="mt-auto pt-2 short:sticky short:bottom-0 short:-mx-4 short:bg-bg2 short:px-4 short:pt-3 short:pb-3">
            <ArcadeButton variant="primary" size="lg" className="w-full short:h-12 short:text-xl" onClick={start}>
              {endless ? 'Start run' : practice ? 'Start practice' : tournament ? 'Start the cup' : 'Start race'}
            </ArcadeButton>
            <p className="mt-3 text-center text-xs text-muted short:hidden">Every race builds a new, fully clearable track.</p>
          </div>
        </aside>
      </div>
    </main>
  )
}

export const args = {
  mode: 'solo',
  nickname: 'Runner',
  characterId: 'ember',
  mapId: 'first-run',
  aiCount: 5,
  difficulty: 'normal',
  length: 'standard',
  track: 'normal',
  rules: 'classic',
  style: 'arcade',
}

export const argTypes = {
  style: { control: 'radio', options: ['gravity', 'arcade'] },
  track: { control: 'radio', options: ['easy', 'normal', 'hard', 'insane'] },
  rules: { control: 'radio', options: ['classic', 'knockout', 'chase'] },
  mode: { control: 'radio', options: ['solo', 'endless', 'practice', 'tournament'] },
  characterId: { control: 'select', options: ['ember', 'dash', 'leaf', 'spark', 'mist', 'rush', 'pixie', 'wave'] },
  mapId: { control: 'select', options: ['first-run', 'the-crossing', 'split-passage', 'broken-grounds', 'final-stretch'] },
  aiCount: { control: 'range', min: 1, max: 7, step: 1 },
}

const RULE_HINT: Record<string, string> = {
  classic: 'First across the line wins. Wipeouts send you back to the last checkpoint.',
  knockout: `Every ${KNOCK_EVERY} seconds the runner in last place is out.`,
  chase: 'A wall follows the pack. Fall behind it and you are out.',
}

const TITLES: Record<string, string> = {
  solo: 'Solo Race',
  endless: 'Endless Run',
  practice: 'Practice',
  tutorial: 'Tutorial',
  tournament: 'Points Cup',
}

/** The cup in order: four maps, the points for each place, and a reshuffle. */
function CupMaps({ maps, onShuffle }: { maps: string[]; onShuffle: () => void }) {
  return (
    <section className="flex min-h-0 flex-col gap-4 p-4 sm:p-8 lg:overflow-y-auto short:gap-3 short:overflow-y-auto short:p-4" aria-label="Cup maps">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-5xl leading-none font-black uppercase italic short:text-3xl">{CUP_RACES} races, one cup</h2>
          <p className="mt-2 max-w-xl text-muted short:mt-1 short:text-sm">Points for every place, plus one for a race with no wipeouts. Most points after the last race takes the cup.</p>
        </div>
        <ArcadeButton size="sm" onClick={onShuffle} icon={<Shuffle className="h-4 w-4" />}>
          New maps
        </ArcadeButton>
      </div>
      <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {maps.map((id, i) => {
          const m = getMap(id)
          return (
            <li key={`${id}-${i}`} className="min-w-0">
              <div className="relative overflow-hidden border-2 border-ink">
                <MapThumb mapId={id} />
                <span className="font-display absolute top-0 left-0 bg-accent px-2 py-0.5 text-sm font-black italic text-ink">Race {i + 1}</span>
              </div>
              <p className="font-display mt-1.5 truncate text-lg leading-none font-black uppercase italic">{m.name}</p>
              <p className={`mt-0.5 text-xs font-semibold ${DIFF_COLOR[m.difficulty]}`}>{m.difficulty}</p>
            </li>
          )
        })}
      </ol>
      <div>
        <h3 className="mb-2 text-sm font-semibold text-muted">Points per place</h3>
        <ol className="flex flex-wrap gap-1.5">
          {TOURNAMENT_POINTS.map((pts, i) => (
            <li key={i} className={`flex min-w-12 flex-col items-center px-2 py-1 ${i === 0 ? 'bg-accent text-ink' : 'bg-bg2 text-text'}`}>
              <span className="font-display text-xs font-bold italic">{i + 1}{['st', 'nd', 'rd'][i] ?? 'th'}</span>
              <span className="font-mono text-base font-bold tabular-nums">{pts}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

const DIFF_COLOR: Record<string, string> = {
  Easy: 'text-success',
  Normal: 'text-text',
  Hard: 'text-accent',
  Expert: 'text-danger',
  Progressive: 'text-accent',
}

/**
 * How hard this map gets from start to finish on the chosen track: one bar per
 * section, peak sections in red.
 */
function DifficultyGraph({ map, track }: { map: MapDef; track: TrackLevel }) {
  const curve = difficultyCurve(map, track)
  const MAX = 1.5
  const peaks = curve.filter((c) => c.peak).length
  const start = curve[0]?.d ?? 0
  const end = curve[curve.length - 1]?.d ?? 0
  const word = (d: number) => (d < 0.45 ? 'gentle' : d < 0.8 ? 'steady' : d < 1.1 ? 'hard' : 'brutal')
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
        <span className="font-semibold">
          Starts {word(start)}, ends {word(end)}
        </span>
        <span className="text-xs text-muted">
          {map.endless ? 'First 60 sections' : `${curve.length} sections`} · <span className="text-danger">{peaks} peaks</span> on {TRACKS[track].label}
        </span>
      </figcaption>
      <div className="flex h-14 items-end gap-px bg-bg2 px-2 pt-2 short:h-10" role="img" aria-label={`Difficulty climbs from ${word(start)} to ${word(end)} with ${peaks} peak sections`}>
        {curve.map((c, i) => (
          <span key={i} className={`min-w-0 flex-1 ${c.peak ? 'bg-danger' : 'bg-plat'}`} style={{ height: `${Math.max(6, (c.d / MAX) * 100)}%` }} />
        ))}
      </div>
    </figure>
  )
}

const SKILL_HINT: Record<Difficulty, string> = {
  easy: 'Slow to react and often wrong-footed.',
  normal: 'Reads the track a moment ahead.',
  hard: 'Plans two switches ahead. Rarely slips.',
  expert: 'Near-instant reactions. Beat it clean.',
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="mb-3 font-display text-xl font-bold uppercase italic short:mb-1.5 short:text-lg">{label}</h3>
      {children}
      {hint && <p className="mt-2 text-sm text-muted short:mt-1 short:text-xs">{hint}</p>}
    </div>
  )
}

function Segmented({
  value,
  onChange,
  options,
  danger,
}: {
  value: string
  onChange: (v: string) => void
  options: { value: string; label: string }[]
  /** an option shown in the danger colour when picked */
  danger?: string
}) {
  return (
    <div className="flex gap-1 bg-bg p-1" role="radiogroup">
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
            className={`h-9 min-w-0 flex-1 px-2 text-sm font-semibold whitespace-nowrap transition-colors duration-150 ${on ? (o.value === danger ? 'bg-danger text-ink' : 'bg-accent text-ink') : 'text-muted hover:text-text'}`}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

