import React, { useEffect, useState } from 'react'
import { ArrowLeft, Check, Copy, Globe, Link2, Minus, Plus, Router, Share2, Wifi } from 'lucide-react'

import { CHARACTERS, getCharacter, getMap, RACE_MAPS, TRACKS, type Difficulty, type TrackLevel } from '../shared/game/data'
import { RACE_STYLES, type RaceLength, type RaceStyle } from '../shared/game/race'
import { sfx } from '../shared/game/audio'
import {
  allReady,
  createRoom,
  clearError,
  setReady,
  joinRoom,
  leaveRoom,
  MAX_RUNNERS,
  normalizeCode,
  startRace,
  updateProfile,
  updateSettings,
  useRoom,
  type ConnectionQuality,
  type Member,
  type Network,
  type RoomSettings,
} from '../shared/net/room'
import { detectLanServerAddress, invitedTo, inviteLink, saveServers, useServers } from '../shared/net/servers'
import { ArcadeButton } from '../shared/ui/ArcadeButton'

import { ServerSettings } from './components/ServerSettings'
import { MapThumb } from '../shared/ui/MapThumb'
import { RunnerSprite } from '../shared/ui/RunnerSprite'
import { StepButton } from '../shared/ui/StepButton'

type Props = Partial<typeof args> & {
  /** driven by the real room rather than the args */
  live?: boolean
  onBack?: () => void
}

export default function MultiplayerLobby(props: Props) {
  const p = { ...args, ...props }
  const room = useRoom()
  const live = !!p.live

  // In the prototype the room decides what shows; alone, the args do.
  const view: View = live
    ? room.status === 'idle'
      ? 'start'
      : room.status === 'connecting'
        ? 'connecting'
        : room.status === 'error'
          ? 'error'
          : room.isHost
            ? 'host'
            : 'guest'
    : (p.state as View)
  const members: Member[] = live ? room.members : MOCK_MEMBERS.slice(0, view === 'host' || view === 'guest' ? p.players : 0)
  const settings: RoomSettings = live ? room.settings : { ...MOCK_SETTINGS }
  const code = live ? room.code : p.code
  const selfId = live ? room.selfId : view === 'guest' ? MOCK_MEMBERS[1].id : MOCK_MEMBERS[0].id
  const error = live ? room.error : 'No room with code K7QF2. Check the code with the host.'

  const [nickname, setNickname] = useState(p.nickname)
  const [characterId, setCharacterId] = useState(p.characterId)
  // opened from an invite link: the code and the network are already filled in
  const [invite] = useState(() => (live ? invitedTo() : null))
  const [joinCode, setJoinCode] = useState(invite?.code ?? '')
  const [network, setNetwork] = useState<Network>(invite?.network ?? (live ? room.network : (p.network as Network)))
  const servers = useServers()
  const roomNetwork: Network = live ? room.network : (p.network as Network)
  const lan = (view === 'host' || view === 'guest' || view === 'connecting' ? roomNetwork : network) === 'lan'
  // LAN runs to the host's Wi-Fi/hotspot IP address; auto-fill it when this page
  // was opened from that IP, otherwise the player types it once and it is saved.
  const [lanIp, setLanIp] = useState(() => servers.signal || detectLanServerAddress())
  const [lanSaved, setLanSaved] = useState(false)
  useEffect(() => {
    if (servers.signal) setLanIp(servers.signal)
  }, [servers.signal])
  const saveLanIp = () => {
    const v = lanIp.trim()
    if (!v) return false
    saveServers({ signal: v })
    setLanSaved(true)
    setTimeout(() => setLanSaved(false), 1400)
    return true
  }

  // push name and runner changes to the room while in it
  useEffect(() => {
    if (!live || room.status !== 'lobby') return
    const t = setTimeout(() => updateProfile(nickname, characterId), 250)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nickname, characterId, live, room.status])

  const back = () => {
    sfx.click()
    if (live) leaveRoom()
    p.onBack?.()
  }

  const inRoom = view === 'host' || view === 'guest'
  const me = members.find((m) => m.id === selfId)
  const ready = live ? !!me?.ready : p.ready
  const everyoneReady = live ? allReady(members) : members.every((m) => m.host || p.ready)
  const racing = live ? room.racing : false

  return (
    <main className="flex h-screen w-full flex-col overflow-hidden bg-bg text-text">
      <header className="flex shrink-0 items-center gap-4 border-b border-surface px-4 py-3 sm:px-8 short:py-1.5">
        <button
          onClick={back}
          className="flex h-10 w-10 items-center justify-center text-muted transition-colors duration-150 hover:bg-bg2 hover:text-text"
          aria-label={inRoom ? 'Leave room' : 'Back to main menu'}
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="font-display text-3xl font-extrabold whitespace-nowrap uppercase italic short:text-2xl">Multiplayer</h1>
        <label className="ml-auto flex items-center gap-3">
          <span className="hidden text-sm text-muted sm:inline">Nickname</span>
          <input
            value={nickname}
            maxLength={12}
            onChange={(e) => setNickname(e.target.value)}
            className="h-10 w-32 border border-surface bg-bg2 px-3 font-semibold text-text outline-none focus:border-accent sm:w-44"
          />
        </label>
      </header>

      {view === 'start' || view === 'connecting' || view === 'error' ? (
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[minmax(0,1.5fr)_minmax(340px,1fr)] lg:overflow-hidden short:grid-cols-[minmax(0,1.4fr)_minmax(260px,1fr)] short:overflow-hidden">
          <section className="flex flex-col gap-10 p-6 sm:p-10 lg:min-h-0 lg:justify-center lg:overflow-y-auto short:min-h-0 short:gap-4 short:overflow-y-auto short:p-4">
            <div>
              <h2 className="font-display text-6xl leading-[0.9] font-black uppercase italic sm:text-7xl short:text-4xl">
                Race people,
                <br />
                <span className="text-accent">not bots</span>
              </h2>
              <p className="mt-4 max-w-lg text-lg text-muted short:mt-2 short:text-sm">
                One runner hosts and gets a five-letter code. Everyone else types it in on their own phone or computer. Up to {MAX_RUNNERS} runners per room.
              </p>
            </div>

            {view !== 'connecting' && (
              <div className="max-w-2xl">
                <h3 className="mb-3 font-display text-xl font-bold uppercase italic short:mb-1.5 short:text-lg">Connection</h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Connection">
                  {NETWORKS.map((n) => {
                    const on = n.id === network
                    const Icon = n.id === 'lan' ? Router : Globe
                    return (
                      <button
                        key={n.id}
                        role="radio"
                        aria-checked={on}
                        onClick={() => {
                          sfx.click()
                          setNetwork(n.id)
                        }}
                        className={`flex items-start gap-3 border-2 px-4 py-3 text-left short:py-2 transition-colors duration-150 ${on ? 'border-accent bg-bg2' : 'border-surface hover:border-muted'}`}
                      >
                        <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${on ? 'text-accent' : 'text-muted'}`} />
                        <span className="min-w-0">
                          <span className="block font-semibold whitespace-nowrap">{n.label}</span>
                          <span className="block text-sm text-muted short:text-xs">{n.text}</span>
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {view !== 'connecting' && network === 'lan' && (
              <div role="note" className="-mt-6 max-w-2xl border-l-4 border-accent bg-bg2 px-3 py-3 text-sm text-muted short:-mt-2">
                <label htmlFor="lan-ip" className="block font-semibold text-text">
                  Host IP address (Wi-Fi / hotspot)
                </label>
                <div className="mt-2 flex gap-2">
                  <input
                    id="lan-ip"
                    value={lanIp}
                    onChange={(e) => setLanIp(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        saveLanIp()
                      }
                    }}
                    placeholder="192.168.43.1:9000"
                    spellCheck={false}
                    autoCapitalize="off"
                    autoComplete="off"
                    inputMode="url"
                    className="h-11 min-w-0 flex-1 border border-surface bg-bg px-3 font-mono text-text outline-none placeholder:text-muted/40 focus:border-accent"
                  />
                  <ArcadeButton onClick={saveLanIp} disabled={!lanIp.trim()} className="shrink-0 px-4">
                    {lanSaved ? 'Saved' : 'Save IP'}
                  </ArcadeButton>
                </div>
                <p className="mt-2">
                  {servers.signal ? (
                    <>
                      LAN rooms run to <span className="font-mono text-text">{servers.signal}</span> over a WebSocket relay: no internet needed. Use <em>Check server</em> under Servers to confirm it is reachable.
                    </>
                  ) : (
                    <>
                      Put every device on the same Wi-Fi or hotspot, run <span className="font-mono text-text">npm run server</span> on the host, and enter its IP here. Android hotspot is usually <span className="font-mono text-text">192.168.43.1:9000</span>, Wi-Fi is often <span className="font-mono text-text">192.168.1.20:9000</span>. A bare IP works too.
                    </>
                  )}
                </p>
              </div>
            )}

            {view === 'connecting' ? (
              <div className="flex items-center gap-4" role="status">
                <Wifi className="h-6 w-6 animate-pulse text-accent" />
                <div>
                  <p className="font-display text-2xl font-bold uppercase italic">{room.isHost || !live ? (lan ? 'Opening a LAN room' : 'Opening a room') : `Joining ${code}`}…</p>
                  <p className="text-sm text-muted">
                    {servers.signal ? `Through the LUTANGAI server at ${servers.signal}.` : lan ? 'Looking for the other device on this network.' : 'Connecting straight to the other device.'}
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex max-w-2xl flex-col gap-8 sm:flex-row sm:items-end short:gap-4">
                <div className="flex-1">
                  <h3 className="mb-3 font-display text-xl font-bold uppercase italic short:mb-1.5 short:text-lg">Host</h3>
                  <ArcadeButton
                    variant="primary"
                    size="lg"
                    className="w-full"
                    disabled={network === 'lan' && !lanIp.trim()}
                    onClick={() => {
                      if (!live) return
                      if (network === 'lan' && !saveLanIp()) return
                      createRoom(nickname, characterId, network)
                    }}
                  >
                    {network === 'lan' ? 'Create LAN room' : 'Create room'}
                  </ArcadeButton>
                </div>
                <span className="hidden pb-4 text-sm text-muted sm:block">or</span>
                <form
                  className="flex-1"
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (!live || joinCode.length !== 5) return
                    if (network === 'lan' && !saveLanIp()) return
                    joinRoom(joinCode, nickname, characterId, network)
                  }}
                >
                  <label htmlFor="room-code" className="mb-3 block font-display text-xl font-bold uppercase italic short:mb-1.5 short:text-lg">
                    {network === 'lan' ? 'Join LAN room' : 'Join with code'}
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="room-code"
                      value={joinCode}
                      onChange={(e) => setJoinCode(normalizeCode(e.target.value))}
                      placeholder="K7QF2"
                      autoComplete="off"
                      autoCapitalize="characters"
                      spellCheck={false}
                      className="h-14 w-full min-w-0 border-2 border-surface bg-bg2 px-3 font-mono text-xl font-bold tracking-[0.2em] text-text uppercase outline-none placeholder:text-muted/40 focus:border-accent sm:px-4 sm:text-2xl sm:tracking-[0.25em] short:px-3 short:text-xl short:tracking-[0.18em]"
                    />
                    <ArcadeButton type="submit" size="lg" disabled={joinCode.length !== 5 || (network === 'lan' && !lanIp.trim())} className="shrink-0 px-6">
                      Join
                    </ArcadeButton>
                  </div>
                </form>
              </div>
            )}

            {view === 'error' && (
              <div role="alert" className="flex max-w-2xl flex-wrap items-center justify-between gap-3 border-l-4 border-danger bg-bg2 px-4 py-3">
                <p className="min-w-0 flex-1 text-text">{error}</p>
                <div className="flex shrink-0 gap-4">
                  {/* LAN trouble: one tap back to an internet room, keeping the code you typed */}
                  {roomNetwork === 'lan' && (
                    <button
                      onClick={() => {
                        setNetwork('internet')
                        if (live) clearError()
                      }}
                      className="py-1 text-sm font-semibold text-accent hover:underline"
                    >
                      Use Internet instead
                    </button>
                  )}
                  {live && (
                    <button onClick={clearError} className="py-1 text-sm font-semibold text-muted hover:text-text hover:underline">
                      Dismiss
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>

          <aside className="flex flex-col gap-4 border-surface bg-bg2 p-6 sm:p-8 lg:min-h-0 lg:overflow-y-auto lg:border-l short:min-h-0 short:overflow-y-auto short:border-l short:p-4">
            <RunnerPicker characterId={characterId} onPick={setCharacterId} />
            <p className="text-sm text-muted">Every device in the room races the same track, built fresh for each race.</p>
            <ServerSettings lan={network === 'lan'} />
          </aside>
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[minmax(0,1.5fr)_minmax(340px,1fr)] lg:overflow-hidden short:grid-cols-[minmax(0,1.4fr)_minmax(260px,1fr)] short:overflow-hidden">
          {/* The code people need, and who has made it in */}
          <section className="flex min-h-0 flex-col gap-8 p-6 sm:p-10 lg:overflow-y-auto short:gap-4 short:overflow-y-auto short:p-4">
            <RoomCode code={code} lan={lan} relay={live && room.transport === 'ws-relay'} serverIp={servers.signal} />
            {live && room.reconnecting && (
              <p role="status" className="-mt-4 border-l-4 border-accent bg-bg2 px-3 py-2 text-sm text-text short:mt-0">
                Reconnecting to the host…
              </p>
            )}
            {racing && (
              <p role="status" className="-mt-4 border-l-4 border-accent bg-bg2 px-3 py-2 text-sm text-text short:mt-0">
                A race is running. New runners can join once it is back in the lobby.
              </p>
            )}

            <div>
              <div className="mb-3 flex items-baseline justify-between">
                <h3 className="font-display text-xl font-bold uppercase italic">Runners</h3>
                <span className="font-mono text-sm text-muted">
                  {members.length + settings.bots} / {MAX_RUNNERS}
                </span>
              </div>
              <ol className="flex flex-col">
                {members.map((m) => (
                  <li key={m.id} className={`grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-3 border-b border-surface py-2.5 ${m.id === selfId ? 'bg-surface/60' : ''}`}>
                    <span className="flex justify-center">
                      <RunnerSprite charId={m.charId} pose="idle" scale={2} animate={false} />
                    </span>
                    <span className="min-w-0 truncate font-semibold">
                      {m.name}
                      {m.id === selfId && <span className="ml-2 text-xs font-bold text-accent">YOU</span>}
                    </span>
                    <span className="flex items-center gap-3">
                      {live && <PingBadge ping={m.ping ?? null} quality={m.quality ?? null} self={m.id === selfId && !m.host} selfPing={room.ping} selfQuality={room.quality} />}
                      <MemberStatus host={m.host} away={live && room.away.includes(m.id)} ready={live ? !!m.ready : p.ready} />
                    </span>
                  </li>
                ))}
                {Array.from({ length: settings.bots }, (_, i) => (
                  <li key={`bot-${i}`} className="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-3 border-b border-surface py-2.5 text-muted">
                    <span className="flex justify-center">
                      <span className="h-3 w-3 -skew-x-12 bg-surface" />
                    </span>
                    <span>Bot rival</span>
                    <span className="pr-3 text-xs">{SKILL[settings.difficulty]}</span>
                  </li>
                ))}
                {members.length + settings.bots < MAX_RUNNERS && (
                  <li className="py-3 text-sm text-muted">
                    {members.length < 2 ? 'Waiting for someone to join with the code…' : `${MAX_RUNNERS - members.length - settings.bots} more can still join.`}
                  </li>
                )}
              </ol>
            </div>
          </section>

          {/* The race everyone will run */}
          <aside className="flex min-h-0 flex-col gap-7 border-surface bg-bg2 p-6 sm:p-8 lg:overflow-y-auto lg:border-l short:gap-4 short:overflow-y-auto short:border-l short:p-4 short:pb-0">
            <RaceSettings settings={settings} editable={view === 'host'} humans={members.length} live={live} />
            <RunnerPicker characterId={characterId} onPick={setCharacterId} compact />

            <div className="mt-auto pt-2 short:sticky short:bottom-0 short:-mx-4 short:bg-bg2 short:px-4 short:py-3">
              {view === 'host' ? (
                <>
                  <ArcadeButton
                    variant="primary"
                    size="lg"
                    className="w-full"
                    disabled={members.length < 2 || !everyoneReady || racing}
                    onClick={() => live && startRace()}
                  >
                    Start race
                  </ArcadeButton>
                  <p className="mt-3 text-center text-xs text-muted short:mt-1.5">
                    {members.length < 2
                      ? 'You need at least one other runner in the room.'
                      : !everyoneReady
                        ? `Waiting for ${members.filter((m) => !m.host && !(live ? m.ready : p.ready)).length} runner(s) to ready up.`
                        : 'Everyone is ready. All devices count down together.'}
                  </p>
                </>
              ) : (
                <>
                  <ArcadeButton
                    variant={ready ? 'ghost' : 'primary'}
                    size="lg"
                    className="w-full"
                    disabled={racing}
                    icon={ready ? <Check className="h-5 w-5" /> : undefined}
                    onClick={() => live && setReady(!ready)}
                  >
                    {ready ? 'Ready · tap to cancel' : 'Ready up'}
                  </ArcadeButton>
                  <p className="mt-3 flex items-center justify-center gap-2 text-center text-xs text-muted short:mt-1.5" role="status">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-accent" />
                    {ready ? 'Waiting for the host to start' : 'The host can start once everyone is ready'}
                    {live && room.ping !== null && <span className="font-mono">· {room.ping} ms</span>}
                    {live && room.quality && <span className={`font-semibold ${QUALITY_TONE[room.quality]}`}>· {QUALITY_LABEL[room.quality]}</span>}
                  </p>
                </>
              )}
            </div>
          </aside>
        </div>
      )}
    </main>
  )
}

export const args = {
  state: 'host',
  nickname: 'Runner',
  characterId: 'ember',
  code: 'K7QF2',
  players: 3,
  network: 'internet',
  ready: false,
}

export const argTypes = {
  state: { control: 'select', options: ['start', 'connecting', 'host', 'guest', 'error'] },
  nickname: { control: 'text' },
  characterId: { control: 'select', options: ['ember', 'dash', 'leaf', 'spark', 'mist', 'rush', 'pixie', 'wave'] },
  code: { control: 'text' },
  players: { control: 'range', min: 1, max: 8, step: 1 },
  network: { control: 'radio', options: ['internet', 'lan'] },
  ready: { control: 'boolean' },
}

const NETWORKS: { id: Network; label: string; text: string }[] = [
  { id: 'internet', label: 'Internet', text: 'Friends anywhere, on any connection.' },
  { id: 'lan', label: 'LAN · Wi-Fi / hotspot IP', text: 'Enter the host IP address. Everyone on the same Wi-Fi or hotspot. No internet needed.' },
]

type View = 'start' | 'connecting' | 'host' | 'guest' | 'error'

const SKILL: Record<Difficulty, string> = { easy: 'Easy', normal: 'Normal', hard: 'Hard', expert: 'Expert' }

const QUALITY_LABEL: Record<ConnectionQuality, string> = { good: 'Good', fair: 'Fair', poor: 'Poor' }
const QUALITY_TONE: Record<ConnectionQuality, string> = { good: 'text-success', fair: 'text-accent', poor: 'text-danger' }
const QUALITY_BAR: Record<ConnectionQuality, string> = { good: 'bg-success', fair: 'bg-accent', poor: 'bg-danger' }

/** Per-runner connection badge: signal bars plus the round trip in ms. */
function PingBadge({ ping, quality, self, selfPing, selfQuality }: { ping: number | null; quality: ConnectionQuality | null; self: boolean; selfPing: number | null; selfQuality: ConnectionQuality | null }) {
  const p = self ? selfPing : ping
  const q = self ? selfQuality : quality
  if (p === null || !q) return <span className="hidden font-mono text-xs text-muted sm:inline">— ms</span>
  const bars = q === 'good' ? 3 : q === 'fair' ? 2 : 1
  return (
    <span className="flex items-center gap-1.5" title={`Connection ${QUALITY_LABEL[q].toLowerCase()} · ${p} ms`} aria-label={`Connection ${QUALITY_LABEL[q].toLowerCase()}, ${p} milliseconds`}>
      <span className="flex items-end gap-px" aria-hidden>
        {[1, 2, 3].map((i) => (
          <span key={i} className={`w-[3px] ${i <= bars ? QUALITY_BAR[q] : 'bg-surface'}`} style={{ height: 4 + i * 3 }} />
        ))}
      </span>
      <span className="hidden font-mono text-xs text-muted tabular-nums sm:inline">{p} ms</span>
    </span>
  )
}

const MOCK_SETTINGS: RoomSettings = { mode: 'solo', mapId: 'the-crossing', length: 'standard', bots: 1, difficulty: 'normal', track: 'normal', skills: true, style: 'arcade' }

/** Where a member stands: host, ready, not ready yet, or reconnecting after a dropout. */
function MemberStatus({ host, away, ready }: { host: boolean; away: boolean; ready: boolean }) {
  if (away) return <span className="pr-3 text-xs font-semibold text-accent">Reconnecting</span>
  if (host) return <span className="pr-3 text-xs text-muted">Host</span>
  return ready ? (
    <span className="flex items-center gap-1 pr-3 text-xs font-semibold text-success">
      <Check className="h-3.5 w-3.5" /> Ready
    </span>
  ) : (
    <span className="pr-3 text-xs text-muted">Not ready</span>
  )
}

const MOCK_MEMBERS: Member[] = [
  { id: 'p-host', name: 'Runner', charId: 'ember', host: true },
  { id: 'p-1', name: 'Jomar', charId: 'dash', host: false },
  { id: 'p-2', name: 'Bea', charId: 'pixie', host: false },
  { id: 'p-3', name: 'Kiko', charId: 'leaf', host: false },
  { id: 'p-4', name: 'Tin', charId: 'wave', host: false },
  { id: 'p-5', name: 'Paolo', charId: 'rush', host: false },
  { id: 'p-6', name: 'Liza', charId: 'mist', host: false },
  { id: 'p-7', name: 'Rafa', charId: 'spark', host: false },
]

function RoomCode({ code, lan, relay, serverIp }: { code: string; lan: boolean; relay?: boolean; serverIp?: string }) {
  const [copied, setCopied] = useState<'code' | 'link' | null>(null)
  const copy = (what: 'code' | 'link', text: string) => {
    sfx.click()
    navigator.clipboard?.writeText(text).then(
      () => {
        setCopied(what)
        setTimeout(() => setCopied(null), 1400)
      },
      () => {},
    )
  }
  const link = inviteLink(code, lan ? 'lan' : 'internet')
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'
  return (
    <div>
      {lan && (
        <p className="mb-2 inline-flex items-center gap-2 bg-surface px-2 py-1 text-xs font-bold text-text">
          <Router className="h-3.5 w-3.5 text-accent" /> LAN room{relay ? ' · server relay' : ''}
        </p>
      )}
      <p className="text-sm text-muted">
        {lan
          ? serverIp
            ? `Room code · on another device on the same Wi-Fi/hotspot, open http://${serverIp}/ , pick LAN, and join with it`
            : 'Room code · on another device on the same Wi-Fi/hotspot, pick LAN under Multiplayer and join with it'
          : 'Room code · enter it on another device under Multiplayer → Join'}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-4">
        <span className="font-mono text-6xl font-bold tracking-[0.2em] text-accent sm:text-7xl short:text-5xl" aria-label={`Room code ${code.split('').join(' ')}`}>
          {code}
        </span>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => copy('code', code)}
            className="flex h-10 items-center gap-2 bg-surface px-3 text-sm font-semibold whitespace-nowrap text-text transition-colors duration-150 hover:bg-surface-hi"
          >
            {copied === 'code' ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4" />}
            {copied === 'code' ? 'Copied' : 'Copy code'}
          </button>
          <button
            onClick={() => {
              if (canShare) {
                sfx.click()
                navigator.share({ title: 'Race me in LUTANGAI', text: `Join my LUTANGAI room: ${code}`, url: link }).catch(() => {})
              } else copy('link', link)
            }}
            className="flex h-10 items-center gap-2 bg-surface px-3 text-sm font-semibold whitespace-nowrap text-text transition-colors duration-150 hover:bg-surface-hi"
          >
            {copied === 'link' ? <Check className="h-4 w-4 text-success" /> : canShare ? <Share2 className="h-4 w-4" /> : <Link2 className="h-4 w-4" />}
            {copied === 'link' ? 'Link copied' : canShare ? 'Share invite' : 'Copy invite link'}
          </button>
        </div>
      </div>
    </div>
  )
}

function RaceSettings({ settings, editable, humans, live }: { settings: RoomSettings; editable: boolean; humans: number; live: boolean }) {
  const map = getMap(settings.mode === 'endless' ? 'endless-run' : settings.mapId)
  const set = (patch: Partial<RoomSettings>) => live && updateSettings(patch)
  const maxBots = MAX_RUNNERS - humans

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h3 className="mb-3 font-display text-xl font-bold uppercase italic">Race</h3>
        <div className="relative shrink-0 overflow-hidden border-2 border-ink">
          <MapThumb mapId={map.id} />
          <div className="absolute inset-x-0 bottom-0 bg-ink/85 px-3 py-1.5 font-display text-lg font-bold uppercase italic">
            <span className="text-accent">{map.num}</span> {map.name}
          </div>
        </div>
      </div>

      {editable ? (
        <>
          <Segmented
            label="Mode"
            value={settings.mode}
            onChange={(v) => set({ mode: v as RoomSettings['mode'] })}
            options={[
              { value: 'solo', label: 'Race to finish' },
              { value: 'endless', label: 'Last standing' },
            ]}
          />
          {settings.mode === 'solo' && (
            <>
              <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Map">
                {RACE_MAPS.map((m) => {
                  const on = m.id === settings.mapId
                  return (
                    <button
                      key={m.id}
                      role="radio"
                      aria-checked={on}
                      aria-label={m.name}
                      onClick={() => {
                        sfx.click()
                        set({ mapId: m.id })
                      }}
                      className={`overflow-hidden border-2 transition-[border-color,opacity] duration-150 ${on ? 'border-accent' : 'border-transparent opacity-60 hover:opacity-100'}`}
                    >
                      <MapThumb mapId={m.id} />
                    </button>
                  )
                })}
              </div>
              <Segmented
                label="Length"
                value={settings.length}
                onChange={(v) => set({ length: v as RaceLength })}
                options={[
                  { value: 'short', label: 'Short' },
                  { value: 'standard', label: 'Standard' },
                  { value: 'long', label: 'Long' },
                ]}
              />
            </>
          )}
          <Segmented
            label="Track"
            value={settings.track ?? 'normal'}
            onChange={(v) => set({ track: v as TrackLevel })}
            options={(['easy', 'normal', 'hard', 'insane'] as TrackLevel[]).map((t) => ({ value: t, label: TRACKS[t].label, tone: t === 'insane' ? 'danger' : undefined }))}
          />
          <div>
            <Segmented
              label="Race style"
              value={settings.style ?? 'arcade'}
              onChange={(v) => set({ style: v as RaceStyle })}
              options={[
                { value: 'gravity', label: RACE_STYLES.gravity.label },
                { value: 'arcade', label: RACE_STYLES.arcade.label },
              ]}
            />
            <p className="mt-1.5 text-xs text-muted">{RACE_STYLES[settings.style ?? 'arcade'].text}</p>
          </div>
          {settings.style !== 'gravity' && (
            <Segmented
              label="Knock-up skills"
              value={settings.skills === false ? 'off' : 'on'}
              onChange={(v) => set({ skills: v === 'on' })}
              options={[
                { value: 'on', label: 'Orbs on' },
                { value: 'off', label: 'Clean racing' },
              ]}
            />
          )}
          <div>
            <h4 className="mb-2 text-sm font-semibold text-muted">Bot rivals</h4>
            <div className="flex items-center gap-3">
              <StepButton label="Fewer bots" disabled={settings.bots <= 0} onClick={() => set({ bots: settings.bots - 1 })}>
                <Minus className="h-4 w-4" />
              </StepButton>
              <span className="w-6 text-center font-mono text-lg font-bold">{settings.bots}</span>
              <StepButton label="More bots" disabled={settings.bots >= maxBots} onClick={() => set({ bots: settings.bots + 1 })}>
                <Plus className="h-4 w-4" />
              </StepButton>
              {settings.bots > 0 && (
                <select
                  value={settings.difficulty}
                  onChange={(e) => set({ difficulty: e.target.value as Difficulty })}
                  aria-label="Bot skill"
                  className="ml-auto h-9 border border-surface bg-bg px-2 text-sm font-semibold text-text outline-none focus:border-accent"
                >
                  {(['easy', 'normal', 'hard', 'expert'] as Difficulty[]).map((d) => (
                    <option key={d} value={d}>
                      {SKILL[d]}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
        </>
      ) : (
        <dl className="grid grid-cols-3 gap-4 text-sm">
          <div>
            <dt className="text-muted">Track</dt>
            <dd className={`font-semibold ${settings.track === 'insane' ? 'text-danger' : ''}`}>{TRACKS[settings.track ?? 'normal'].label}</dd>
          </div>
          <div>
            <dt className="text-muted">Style</dt>
            <dd className="font-semibold">{RACE_STYLES[settings.style ?? 'arcade'].label}</dd>
          </div>
          <div>
            <dt className="text-muted">Skills</dt>
            <dd className="font-semibold">{settings.style === 'gravity' || settings.skills === false ? 'Off' : 'On'}</dd>
          </div>
          <div>
            <dt className="text-muted">Mode</dt>
            <dd className="font-semibold">{settings.mode === 'endless' ? 'Last standing' : 'Race'}</dd>
          </div>
          <div>
            <dt className="text-muted">Length</dt>
            <dd className="font-semibold capitalize">{settings.mode === 'endless' ? '—' : settings.length}</dd>
          </div>
          <div>
            <dt className="text-muted">Bots</dt>
            <dd className="font-semibold">{settings.bots ? `${settings.bots} · ${SKILL[settings.difficulty]}` : 'None'}</dd>
          </div>
        </dl>
      )}
    </div>
  )
}

function RunnerPicker({ characterId, onPick, compact }: { characterId: string; onPick: (id: string) => void; compact?: boolean }) {
  const runner = getCharacter(characterId)
  return (
    <div>
      <div className="mb-3 flex items-baseline justify-between">
        <h3 className="font-display text-xl font-bold uppercase italic">Your runner</h3>
        <span className="text-sm font-semibold" style={{ color: runner.color }}>
          {runner.name}
        </span>
      </div>
      <div className={`grid gap-2 ${compact ? 'grid-cols-8 short:grid-cols-4' : 'grid-cols-4'}`} role="radiogroup" aria-label="Runner">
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
                onPick(c.id)
              }}
              className={`flex aspect-square items-center justify-center border-2 transition-[border-color,background-color] duration-150 ${on ? 'border-accent bg-surface' : 'border-transparent bg-bg hover:bg-surface'}`}
            >
              <RunnerSprite charId={c.id} pose={on ? 'run' : 'idle'} scale={compact ? 2 : 3} animate={on} className={compact ? '' : 'short:h-[48px]! short:w-[40px]!'} />
            </button>
          )
        })}
      </div>
    </div>
  )
}

function Segmented({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string; tone?: 'danger' }[] }) {
  return (
    <div>
      <h4 className="mb-2 text-sm font-semibold text-muted">{label}</h4>
      <div className="flex gap-1 bg-bg p-1" role="radiogroup" aria-label={label}>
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
              className={`h-9 min-w-0 flex-1 px-2 text-sm font-semibold whitespace-nowrap transition-colors duration-150 ${on ? (o.tone === 'danger' ? 'bg-danger text-ink' : 'bg-accent text-ink') : 'text-muted hover:text-text'}`}
            >
              {o.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

