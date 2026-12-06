import React, { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'

import Title from '../gvegPnBQDsP92ziUnbifNs.frame'
import Loading from '../fAnowYyn841YNq6YdqGhe4.frame'
import MainMenu from '../8PxSgDhfnLQN2eJAP1djZ4.frame'
import RaceSetup from '../jEQySVLXuJDpBhX3W8WPaX.frame'
import MultiplayerLobby from '../7oiHAK4smAZ82eoLySKJzi.frame'
import Race from '../mseL9tz4HyKfns3EstwMha.frame'
import Results from '../wMYvKLCWHERmuowtWjjiNf.frame'
import Leaderboards from '../v9qmJq9j2GFkVwS2TPt9aT.frame'
import Credits from '../fFXqUbfwE7tf8FECHS1sZ9.frame'

import { setSoundEnabled } from '../shared/game/audio'
import { cupOver, newCup, scoreCupRace, type Cup } from '../shared/game/cup'
import { dailyChallenge, dailyMap, dailySeed, getGhost, loadProfile, markSeen, offerGhost, offerPersonalBest, outfitFor, saveProfile, today, type Ghost } from '../shared/game/profile'
import { wearOutfit } from '../shared/game/sprites'
import { DEFAULT_CONFIG, type GameMode, type RaceConfig } from '../shared/game/race'
import type { Quality, RaceSummary } from '../shared/game/RaceView'
import { newMatchSeed } from '../shared/game/rng'
import { getRoom, leaveRoom, markRaceOver, retire, useRoom, voteRematch } from '../shared/net/room'
import { invitedTo } from '../shared/net/servers'
import { registerOffline } from '../shared/game/offline'

import { RotatePrompt } from './components/RotatePrompt'

const TITLE = 'gvegPnBQDsP92ziUnbifNs'
const LOADING = 'fAnowYyn841YNq6YdqGhe4'
const MENU = '8PxSgDhfnLQN2eJAP1djZ4'
const SETUP = 'jEQySVLXuJDpBhX3W8WPaX'
const LOBBY = '7oiHAK4smAZ82eoLySKJzi'
const RACE = 'mseL9tz4HyKfns3EstwMha'
const RESULTS = 'wMYvKLCWHERmuowtWjjiNf'
const BOARDS = 'v9qmJq9j2GFkVwS2TPt9aT'
const CREDITS = 'fFXqUbfwE7tf8FECHS1sZ9'

/** Screens grouped the way a player meets them. */
export const folders = [
  { id: 'start', name: 'Start', frames: [TITLE, LOADING] },
  { id: 'menus', name: 'Menus', frames: [MENU, SETUP, LOBBY, BOARDS, CREDITS] },
  { id: 'race', name: 'Race', frames: [RACE, RESULTS] },
]

/** The size every frame draws at, unless one exports its own. */
export const viewport = 'web'

export const args = {
  sound: true,
  quality: 'high',
}

export const argTypes = {
  sound: { control: 'boolean' },
  quality: { control: 'radio', options: ['high', 'medium', 'low'] },
}

type Props = Partial<typeof args> & { start?: string }

export default function Lutangai(props: Props) {
  const [screen, view, charId] = useScreens(props)
  const still = useReducedMotion()
  useLandscapeLock()
  return (
    <div className="relative h-screen w-full overflow-hidden bg-bg">
      <AnimatePresence initial={false} mode="popLayout">
        <motion.div
          key={screen}
          className="absolute inset-y-0 right-[env(safe-area-inset-right)] left-[env(safe-area-inset-left)]"
          initial={still ? { opacity: 0 } : { opacity: 0, x: 48, y: -16 }}
          animate={{ opacity: 1, x: 0, y: 0 }}
          exit={still ? { opacity: 0 } : { opacity: 0, x: -48, y: 16 }}
          transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
        >
          {view}
        </motion.div>
      </AnimatePresence>
      {/* phones and iPads play landscape only, from the loading screen on */}
      <RotatePrompt charId={charId} />
    </div>
  )
}

/**
 * On a phone or tablet, the first tap goes fullscreen and locks the screen to landscape,
 * where the browser allows it (Android, iPad). Browsers need a tap before either, so it
 * waits for one. Where it is refused, the rotate prompt still asks to turn the device.
 */
function useLandscapeLock() {
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia('(pointer: coarse)').matches) return
    // inside the editor's preview the game is not the whole page: leave the screen alone
    if (window.self !== window.top) return
    const lock = async () => {
      try {
        if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })
        const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }
        await o?.lock?.('landscape')
      } catch {
        // not allowed here (iPhone Safari): turning the device by hand still works
      }
    }
    // an installed app may already be allowed to lock without a tap
    const o = screen.orientation as (ScreenOrientation & { lock?: (o: string) => Promise<void> }) | undefined
    o?.lock?.('landscape').catch(() => {})
    window.addEventListener('pointerdown', lock, { once: true })
    return () => window.removeEventListener('pointerdown', lock)
  }, [])
}

/** Never raced, never finished or skipped the tutorial. */
function isNewPlayer() {
  const p = loadProfile()
  return !p.tutorialDone && p.stats.races === 0 && !p.seen?.includes('first-run')
}

/** Which screen is up, and the screen itself. */
function useScreens(props: Props): [string, React.ReactNode, string] {
  const { sound, quality, start } = { ...args, ...props }
  // the game opens on the splash, then loads, then the title waits for a tap
  const [screen, setScreen] = useState(() => start ?? TITLE)
  const [titleState, setTitleState] = useState<'splash' | 'title'>(() => (start === TITLE ? 'title' : 'splash'))
  /** the settings a points cup was set up with, used for all four of its races */
  const cupBase = useRef<RaceConfig | null>(null)
  const [config, setConfig] = useState<RaceConfig>(() => {
    const p = loadProfile()
    return { ...DEFAULT_CONFIG, characterId: p.charId, nickname: p.nickname }
  })
  // a brand-new player goes from loading straight into the tutorial, then to the menu
  const [firstRun, setFirstRun] = useState(isNewPlayer)
  const [welcome, setWelcome] = useState(false)
  const [seed, setSeed] = useState(() => newMatchSeed())
  const [summary, setSummary] = useState<RaceSummary | null>(null)
  const [daily, setDaily] = useState(false)
  const [ghost, setGhost] = useState<Ghost | null>(null)
  const [newGhost, setNewGhost] = useState(false)
  const [cup, setCup] = useState<Cup | null>(null)
  /** today's challenge, when this race was the daily run */
  const [challenge, setChallenge] = useState<{ text: string; done: boolean } | null>(null)
  // settings start from the controls and can be changed in the menu
  const [soundOn, setSoundOn] = useState(sound)
  const [gfx, setGfx] = useState(quality as Quality)
  const room = useRoom()
  const lastRace = useRef(room.race)

  // offline play: cache the game once it has loaded (only where a service worker is deployed)
  useEffect(() => registerOffline(), [])
  // opened from an invite link: straight to the lobby once the loading screen is done
  const invite = useRef(invitedTo())

  useEffect(() => setSoundOn(sound), [sound])
  useEffect(() => setGfx(quality as Quality), [quality])
  useEffect(() => setSoundEnabled(soundOn), [soundOn])
  // your runner wears the outfit you picked for them
  useEffect(() => wearOutfit(config.characterId, outfitFor(config.characterId).filter), [config.characterId])

  // whoever is in the room goes to the track the moment the host starts
  useEffect(() => {
    const r = room.race
    if (!r || r === lastRace.current) return
    lastRace.current = r
    const self = getRoom()
    const me = r.humans.find((h) => h.id === self.selfId)
    if (!me) return
    setConfig({
      ...DEFAULT_CONFIG,
      mode: r.settings.mode,
      mapId: r.settings.mode === 'endless' ? 'endless-run' : r.settings.mapId,
      length: r.settings.length,
      difficulty: r.settings.difficulty,
      track: r.settings.track ?? 'normal',
      skills: r.settings.skills !== false,
      style: r.settings.style ?? 'arcade',
      aiCount: r.bots.length,
      rules: r.settings.mode === 'endless' ? 'elimination' : 'classic',
      nickname: me.name,
      characterId: me.charId,
      online: { localId: self.selfId, isHost: self.isHost, humans: r.humans, bots: r.bots, startAt: r.startAt },
    })
    setSeed(r.seed)
    setScreen(RACE)
  }, [room.race])

  const online = !!config.online

  // the room is gone mid-race (host closed it or the link could not be recovered): back to the lobby's message
  useEffect(() => {
    if (screen === RACE && online && room.status === 'error') setScreen(LOBBY)
  }, [screen, online, room.status])

  const race = (c: RaceConfig, opts: { seed?: number; daily?: boolean } = {}) => {
    setConfig(c)
    setSeed(opts.seed ?? newMatchSeed())
    setDaily(!!opts.daily)
    setGhost(c.mode === 'solo' ? getGhost(c.mapId, c.length, c.track) : null)
    if (c.mode !== 'tutorial') {
      saveProfile({
        charId: c.characterId,
        nickname: c.nickname,
        ...(c.mode !== 'tournament' ? { last: { mode: c.mode, mapId: c.mapId, length: c.length } } : {}),
      })
    }
    setScreen(RACE)
  }

  const startDaily = () =>
    race(
      { ...DEFAULT_CONFIG, mode: 'solo', mapId: dailyMap(), aiCount: 5, difficulty: 'normal', length: 'standard', nickname: config.nickname, characterId: config.characterId },
      { seed: dailySeed(), daily: true },
    )

  const cupRace = (c: Cup) => {
    const base = cupBase.current
    race({
      ...DEFAULT_CONFIG,
      ...(base ? { aiCount: base.aiCount, difficulty: base.difficulty, track: base.track, style: base.style, skills: base.skills, length: base.length } : { aiCount: 5, difficulty: 'normal' as const }),
      mode: 'tournament',
      mapId: c.maps[c.round],
      rules: 'classic',
      nameSeed: c.seed,
      nickname: base?.nickname ?? config.nickname,
      characterId: base?.characterId ?? config.characterId,
    })
  }

  /** A new cup: from the setup screen's choices, or a fresh draw with the same settings to go again. */
  const startCup = (setup?: RaceConfig) => {
    if (setup) cupBase.current = setup
    const c = newCup(setup?.nameSeed ?? newMatchSeed())
    setCup(c)
    cupRace(c)
  }

  const raceGhost = () => {
    const g = summary ? getGhost(summary.mapId, summary.length, summary.track) : null
    if (!g) return
    race({ ...config, online: null, mode: 'solo', mapId: g.mapId, length: g.length, track: g.track ?? 'normal' }, { seed: g.seed })
  }

  /** Stats, the daily best and a new ghost, kept on this device. */
  const record = (s: RaceSummary) => {
    const me = s.standings.find((x) => x.isPlayer)
    const p = loadProfile()
    const counts = s.mode !== 'practice' && s.mode !== 'tutorial'
    const won = !!me && me.position === 1 && (me.finished || s.mode === 'endless') && counts && s.standings.length > 1
    const d = today()
    const time = me?.finishTime ?? s.time
    const prevDaily = p.daily.date === d ? p.daily.best : null
    // the daily challenge, checked on the daily run only
    let dailyState = p.daily
    if (daily) {
      const ch = dailyChallenge()
      const met = !!me && ch.test({ finished: me.finished, position: me.position, deaths: me.deaths, perfects: me.perfects ?? s.perfects, field: s.standings.length })
      const done = (p.daily.date === d && !!p.daily.done) || met
      dailyState = { date: d, best: me?.finished ? (prevDaily === null ? time : Math.min(prevDaily, time)) : prevDaily, done }
      setChallenge({ text: ch.text, done })
    } else setChallenge(null)
    // finishing the tutorial is remembered, so the menu stops pointing new players at it
    if (s.mode === 'tutorial' && me?.finished) {
      saveProfile({ tutorialDone: true })
      markSeen('tutorial-v2')
    }
    // a cup is won once all four races are in and you top the table
    let cupWon = false
    if (s.mode === 'tournament' && cup) {
      const next = scoreCupRace(cup, s.standings)
      cupWon = cupOver(next) && !!next.table[0]?.isPlayer
      setCup(next)
    }
    saveProfile({
      stats: {
        races: p.stats.races + 1,
        wins: p.stats.wins + (won ? 1 : 0),
        bestEndless: s.mode === 'endless' ? Math.max(p.stats.bestEndless, me?.distance ?? 0) : p.stats.bestEndless,
        switches: p.stats.switches + (me?.switches ?? 0),
        perfects: p.stats.perfects + (counts ? (me?.perfects ?? s.perfects) : 0),
        cupWins: p.stats.cupWins + (cupWon ? 1 : 0),
        insane: p.stats.insane + (counts && s.track === 'insane' && me?.finished ? 1 : 0),
        podiums: p.stats.podiums + (counts && me?.finished && me.position <= 3 && s.standings.length > 1 ? 1 : 0),
      },
      daily: dailyState,
    })
    // Lightweight PB for Leaderboards — solo / tournament / online finishes only.
    if (
      counts &&
      me?.finished &&
      (s.mode === 'solo' || s.mode === 'tournament' || s.mode === 'online')
    ) {
      offerPersonalBest({
        time,
        charId: me.charId,
        nickname: p.nickname || 'Runner',
        recordedAt: d,
        position: me.position,
        mode: s.mode,
        mapId: s.mapId,
        length: s.length,
        track: s.track ?? 'normal',
      })
    }
    const saved =
      !!s.samples?.length && !!me?.finished && s.mode === 'solo' && !online
        ? offerGhost({ seed: s.seed, mapId: s.mapId, length: s.length, track: s.track, charId: me.charId, time, samples: s.samples })
        : false
    setNewGhost(saved)
  }

  const startTutorial = () =>
    race({ ...config, online: null, mode: 'tutorial', mapId: 'first-run', aiCount: 1, difficulty: 'easy', length: 'standard', track: 'normal', style: 'arcade', skills: true, rules: 'classic' })

  /** The first-run tutorial is over, finished or skipped: on to the menu. */
  const endFirstRun = (finished: boolean) => {
    markSeen('first-run')
    setFirstRun(false)
    setWelcome(finished)
    setConfig((c) => ({ ...DEFAULT_CONFIG, nickname: c.nickname, characterId: c.characterId }))
    setScreen(MENU)
  }

  const toMenu = () => {
    setCup(null)
    leaveRoom()
    setConfig((c) => ({ ...c, online: null, mode: 'solo' }))
    setScreen(MENU)
  }

  return [screen, render(), config.characterId]

  function render() {
  if (screen === TITLE) {
    return (
      <Title
        state={titleState}
        charId={config.characterId}
        onSplashDone={() => setScreen(LOADING)}
        onStart={() => (firstRun ? startTutorial() : setScreen(MENU))}
      />
    )
  }
  if (screen === LOADING) {
    return (
      <Loading
        charId={config.characterId}
        next={firstRun && !invite.current ? 'tutorial' : 'menu'}
        onDone={() => {
          // an invite link goes straight to the room; everyone else meets the title
          if (invite.current) setScreen(LOBBY)
          else {
            setTitleState('title')
            setScreen(TITLE)
          }
        }}
      />
    )
  }
  if (screen === BOARDS) {
    return <Leaderboards live onBack={() => setScreen(MENU)} />
  }
  if (screen === CREDITS) {
    return <Credits onBack={() => setScreen(MENU)} />
  }
  if (screen === SETUP) {
    return (
      <RaceSetup
        key={config.mode}
        mode={config.mode}
        nickname={config.nickname}
        characterId={config.characterId}
        mapId={config.mapId}
        aiCount={config.aiCount}
        difficulty={config.difficulty}
        length={config.length}
        track={config.track}
        rules={config.rules === 'elimination' ? 'classic' : config.rules}
        style={config.style ?? 'arcade'}
        onBack={() => setScreen(MENU)}
        onStart={(c) => (c.mode === 'tournament' ? startCup(c) : race(c))}
      />
    )
  }
  if (screen === LOBBY) {
    return <MultiplayerLobby live nickname={config.nickname} characterId={config.characterId} onBack={toMenu} />
  }
  if (screen === RACE) {
    return (
      <Race
        key={seed}
        config={config}
        seed={seed}
        fixedSeed={daily}
        quality={gfx}
        ghost={ghost}
        label={daily ? 'Daily run' : config.mode === 'tournament' && cup ? `Cup race ${cup.round + 1} of 4` : ghost && ghost.seed === seed ? 'Ghost race' : undefined}
        state="playing"
        onQualityDrop={setGfx}
        onQuit={() => {
          if (firstRun && config.mode === 'tutorial') endFirstRun(false)
          else if (online) {
            retire()
            setScreen(getRoom().status === 'idle' ? MENU : LOBBY)
          } else setScreen(MENU)
        }}
        onFinish={(s) => {
          // the host's race is done: the room opens to new runners again
          if (online) markRaceOver()
          record(s)
          if (firstRun && s.mode === 'tutorial') {
            endFirstRun(true)
            return
          }
          setSummary(s)
          setScreen(RESULTS)
        }}
      />
    )
  }
  if (screen === RESULTS) {
    return (
      <Results
        live
        style={config.style ?? 'arcade'}
        {...(summary ? { standings: summary.standings, mapId: summary.mapId, mode: summary.mode, time: summary.time, perfects: summary.perfects, length: summary.length, track: summary.track } : {})}
        lessons={summary?.lessons ?? null}
        online={online}
        rematch={online && room.status === 'lobby' ? { votes: room.rematch.length, total: room.members.length, voted: room.rematch.includes(room.selfId), host: room.isHost } : null}
        onRematch={voteRematch}
        roomNotice={online && room.status === 'error' ? room.error : null}
        onTutorial={startTutorial}
        newGhost={newGhost}
        hasGhost={!!summary && summary.mode === 'solo' && !!getGhost(summary.mapId, summary.length, summary.track)}
        cup={summary?.mode === 'tournament' && cup ? cup : null}
        challenge={challenge}
        onGhost={raceGhost}
        onRaceAgain={() => {
          if (online) setScreen(getRoom().status === 'idle' ? MENU : LOBBY)
          else if (summary?.mode === 'tournament' && cup) cupOver(cup) ? startCup() : cupRace(cup)
          else if (daily) startDaily()
          else race(config)
        }}
        onChangeSetup={() => setScreen(SETUP)}
        onMenu={toMenu}
      />
    )
  }
  return (
    <MainMenu
      welcome={welcome}
      quality={gfx}
      sound={soundOn}
      charId={config.characterId}
      onSound={setSoundOn}
      onQuality={setGfx}
      onCharacter={(id) => {
        setConfig((c) => ({ ...c, characterId: id }))
        saveProfile({ charId: id })
      }}
      onDaily={startDaily}
      onOpen={(s) => setScreen(s === 'leaderboards' ? BOARDS : CREDITS)}
      onContinue={() => {
        const last = loadProfile().last
        if (!last) return
        race({ ...(config.mode === 'tutorial' || config.online ? DEFAULT_CONFIG : config), online: null, mode: last.mode, mapId: last.mapId, length: last.length, nickname: config.nickname, characterId: config.characterId })
      }}
      onSelect={(mode: GameMode) => {
        if (mode === 'online') {
          setScreen(LOBBY)
          return
        }
        if (mode === 'tutorial') {
          startTutorial()
          return
        }
        // a finished tutorial or online race should not leak its setup into a solo race
        setConfig((c) => ({ ...(c.mode === 'tutorial' || c.online ? DEFAULT_CONFIG : c), mode, nickname: c.nickname, characterId: c.characterId }))
        setScreen(SETUP)
      }}
    />
  )
  }
}
