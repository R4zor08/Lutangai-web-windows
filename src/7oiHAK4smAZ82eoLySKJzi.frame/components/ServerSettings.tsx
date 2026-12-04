import React, { useEffect, useState } from 'react'
import { ChevronDown, Server } from 'lucide-react'

import { sfx } from '../../shared/game/audio'
import { checkServerHealth, DEFAULT_SERVERS, resetServers, saveServers, useServers, type ServerHealth } from '../../shared/net/servers'

/**
 * Where rooms find each other: the public broker by default, or a LUTANGAI server on
 * this Wi-Fi for LAN play with no internet, plus STUN and optional local TURN relays.
 * Closed by default; most players never need it.
 */
export function ServerSettings({ lan }: { lan: boolean }) {
  const s = useServers()
  const [open, setOpen] = useState(() => !!s.signal || lan)
  const [signal, setSignal] = useState(s.signal)
  const [secure, setSecure] = useState(s.secure)
  const [stun, setStun] = useState(s.stun.join('\n'))
  const [turn, setTurn] = useState(s.turn.map((t) => [t.urls, t.username, t.credential].join(' ')).join('\n'))
  const [saved, setSaved] = useState(false)
  const [checking, setChecking] = useState(false)
  const [health, setHealth] = useState<ServerHealth | null>(null)

  // keep the field in sync when the IP is saved from the LAN panel above
  useEffect(() => {
    setSignal(s.signal)
  }, [s.signal])

  const save = () => {
    sfx.click()
    saveServers({
      signal,
      secure,
      stun: stun.split('\n'),
      turn: turn
        .split('\n')
        .map((l) => l.trim().split(/\s+/))
        .filter((p) => p[0])
        .map(([urls, username = '', credential = '']) => ({ urls, username, credential })),
    })
    setSaved(true)
    setTimeout(() => setSaved(false), 1400)
  }

  const check = async () => {
    sfx.click()
    setChecking(true)
    setHealth(null)
    const draft = { ...s, signal: signal.trim().replace(/^(wss?|https?):\/\//, '').replace(/\/+$/, ''), secure }
    const result = await checkServerHealth(draft)
    setHealth(result)
    setChecking(false)
  }

  const insecureOrigin = typeof location !== 'undefined' && location.protocol === 'http:' && !secure && !!signal

  return (
    <div className="border-t border-surface pt-4">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 text-left text-sm font-semibold text-muted transition-colors duration-150 hover:text-text"
      >
        <Server className="h-4 w-4" />
        <span className="flex-1">Servers{s.signal ? ` · ${s.signal}` : ' · public'}</span>
        <ChevronDown className={`h-4 w-4 transition-transform duration-150 ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="mt-3 flex flex-col gap-3 text-sm">
          <p className="text-muted">
            {lan
              ? 'LAN rooms connect straight to the host IP address over a WebSocket relay, so no internet, STUN or TURN is needed. Run the server on the host (npm run server), put every device on the same Wi-Fi or hotspot, and enter its IP here — or just open http://<IP>:9000 in the browser and it fills in itself.'
              : 'Leave empty to use the public matchmaking server. Add a TURN relay if friends on strict networks cannot connect.'}
          </p>
          <label className="flex flex-col gap-1">
            <span className="font-semibold text-text">{lan ? 'Host IP address (Wi-Fi / hotspot)' : 'LUTANGAI server'}</span>
            <input
              value={signal}
              onChange={(e) => {
                setSignal(e.target.value)
                setHealth(null)
              }}
              placeholder={lan ? '192.168.43.1:9000 (hotspot) or 192.168.1.20:9000 (Wi-Fi)' : '192.168.1.20:9000'}
              spellCheck={false}
              autoCapitalize="off"
              className="h-10 border border-surface bg-bg px-3 font-mono text-text outline-none placeholder:text-surface focus:border-accent"
            />
          </label>
          <label className="flex items-center gap-2 text-text">
            <input type="checkbox" checked={secure} onChange={(e) => setSecure(e.target.checked)} className="h-4 w-4 accent-[#FFC928]" />
            Secure (https / wss)
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={check}
              disabled={!signal.trim() || checking}
              className="h-9 bg-surface px-3 font-semibold whitespace-nowrap text-text transition-colors duration-150 hover:bg-surface-hi disabled:opacity-50"
            >
              {checking ? 'Checking…' : 'Check server'}
            </button>
            {health && (
              <span role="status" className={`text-xs font-semibold ${health.ok ? 'text-success' : 'text-danger'}`}>
                {health.ok
                  ? `Reachable · relay ${health.wsPath ?? '/ws'} · ${health.rooms ?? 0} room(s)${health.iceAvailable ? ' · TURN ready' : ''}`
                  : `Not reachable: ${health.error ?? 'unknown error'}`}
              </span>
            )}
          </div>
          {health?.ok && health.lanAddresses && health.lanAddresses.length > 0 && (
            <p className="text-xs text-muted">
              Server LAN addresses:{' '}
              <span className="font-mono text-text">{health.lanAddresses.map((a) => a.address).join(', ')}</span>
            </p>
          )}
          {insecureOrigin && (
            <p className="text-xs text-muted">
              Plain http works for LAN play. Installing the app (PWA) and some browser features need https; WebRTC internet rooms work either way.
            </p>
          )}
          <label className="flex flex-col gap-1">
            <span className="font-semibold text-text">STUN servers</span>
            <textarea
              value={stun}
              onChange={(e) => setStun(e.target.value)}
              rows={2}
              spellCheck={false}
              className="border border-surface bg-bg px-3 py-2 font-mono text-xs text-text outline-none focus:border-accent"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold text-text">Your own TURN relays (this device only)</span>
            <textarea
              value={turn}
              onChange={(e) => setTurn(e.target.value)}
              rows={2}
              placeholder="turn:turn.example.com:3478 user password"
              spellCheck={false}
              className="border border-surface bg-bg px-3 py-2 font-mono text-xs text-text outline-none placeholder:text-surface focus:border-accent"
            />
            <span className="text-xs text-muted">
              Saved in this browser only, never in the game code. A server with TURN_SECRET set hands out short-lived credentials automatically, so you do not need to enter any.
            </span>
          </label>
          <div className="flex gap-3">
            <button onClick={save} className="h-9 bg-accent px-4 font-semibold whitespace-nowrap text-ink transition-opacity duration-150 hover:opacity-90">
              {saved ? 'Saved' : 'Save'}
            </button>
            <button
              onClick={() => {
                resetServers()
                setSignal('')
                setSecure(false)
                setStun(DEFAULT_SERVERS.stun.join('\n'))
                setTurn('')
                setHealth(null)
              }}
              className="h-9 px-2 font-semibold whitespace-nowrap text-muted transition-colors duration-150 hover:text-text"
            >
              Use defaults
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
