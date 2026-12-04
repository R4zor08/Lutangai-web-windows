// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MotionGlobalConfig } from 'framer-motion'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import Title from '../src/gvegPnBQDsP92ziUnbifNs.frame'
import Loading from '../src/fAnowYyn841YNq6YdqGhe4.frame'
import MainMenu from '../src/8PxSgDhfnLQN2eJAP1djZ4.frame'
import RaceSetup from '../src/jEQySVLXuJDpBhX3W8WPaX.frame'
import MultiplayerLobby from '../src/7oiHAK4smAZ82eoLySKJzi.frame'
import Results from '../src/wMYvKLCWHERmuowtWjjiNf.frame'
import Leaderboards from '../src/v9qmJq9j2GFkVwS2TPt9aT.frame'
import Credits from '../src/fFXqUbfwE7tf8FECHS1sZ9.frame'
import Race from '../src/mseL9tz4HyKfns3EstwMha.frame'
import { SettingsPanel } from '../src/8PxSgDhfnLQN2eJAP1djZ4.frame/components/SettingsPanel'
import { RotatePrompt } from '../src/248Qb35YXFVnUtBMXK6ZF5.prototype/components/RotatePrompt'
import { RaceProgress } from '../src/mseL9tz4HyKfns3EstwMha.frame/components/RaceProgress'
import { StartSequence } from '../src/mseL9tz4HyKfns3EstwMha.frame/components/StartSequence'
import type { Hud, LiveTick } from '../src/shared/game/RaceView'
import { DEFAULT_CONFIG, type RaceConfig } from '../src/shared/game/race'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  })
  globalThis.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof IntersectionObserver
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
  HTMLCanvasElement.prototype.getContext = (() => ({
    fillRect: () => {},
    clearRect: () => {},
    save: () => {},
    restore: () => {},
    beginPath: () => {},
    rect: () => {},
    clip: () => {},
    translate: () => {},
    scale: () => {},
    rotate: () => {},
    fillText: () => {},
    measureText: () => ({ width: 40 }),
    moveTo: () => {},
    lineTo: () => {},
    arc: () => {},
    ellipse: () => {},
    closePath: () => {},
    fill: () => {},
    stroke: () => {},
    drawImage: () => {},
    setTransform: () => {},
    fillStyle: '',
    strokeStyle: '',
    globalAlpha: 1,
    lineWidth: 1,
  })) as unknown as typeof HTMLCanvasElement.prototype.getContext
})

beforeEach(() => {
  localStorage.clear()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  host.remove()
  vi.useRealTimers()
})

function render(el: React.ReactElement) {
  act(() => {
    root.render(el)
  })
}

function clickButton(pattern: RegExp | string) {
  const buttons = Array.from(host.querySelectorAll('button'))
  const btn = buttons.find((b) => {
    const label = (b.textContent ?? '').trim()
    const aria = (b.getAttribute('aria-label') ?? '').trim()
    if (typeof pattern === 'string') return label.includes(pattern) || aria.includes(pattern)
    return pattern.test(label) || pattern.test(aria)
  })
  expect(btn, `Expected button matching ${String(pattern)}`).toBeTruthy()
  act(() => {
    btn!.click()
  })
  return btn!
}

describe('Phase 2 UI/UX Screens, Navigation, Responsive Layouts & HUD Components', () => {
  it('renders Title and hands off after splash/title interaction', () => {
    vi.useFakeTimers()
    const onSplashDone = vi.fn()
    const onStart = vi.fn()

    render(<Title state="splash" charId="ember" onSplashDone={onSplashDone} onStart={onStart} />)
    expect(host.textContent).toContain('An original gravity racer')
    act(() => {
      vi.advanceTimersByTime(1400)
    })
    expect(onSplashDone).toHaveBeenCalledTimes(1)

    render(<Title state="title" charId="ember" onSplashDone={onSplashDone} onStart={onStart} />)
    act(() => {
      vi.advanceTimersByTime(300)
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }))
    })
    expect(onStart).toHaveBeenCalledTimes(1)
  })

  it('renders Loading, MainMenu (with Race submenu & SettingsPanel), Leaderboards, and Credits', async () => {
    const onSelect = vi.fn()
    const onOpen = vi.fn()
    const onSound = vi.fn()

    render(<Loading state="ready" charId="dash" />)
    expect(host.textContent?.toUpperCase()).toContain('READY')

    render(<MainMenu demo={false} sound={true} quality="high" charId="ember" onSelect={onSelect} onOpen={onOpen} onSound={onSound} />)
    expect(host.textContent).toContain('Race')
    expect(host.textContent).toContain('Endless')
    expect(host.textContent).toContain('Multiplayer')

    clickButton(/^Race/)
    await act(async () => {
      await new Promise((r) => setTimeout(r, 250))
    })
    expect(host.textContent).toContain('Solo race')
    expect(host.textContent).toContain('Points cup')
    expect(host.textContent).toContain('Practice')
    expect(host.textContent).toContain('Tutorial')

    clickButton(/Back/)
    await act(async () => {
      await new Promise((r) => setTimeout(r, 250))
    })
    clickButton(/Leaderboards/)
    expect(onOpen).toHaveBeenCalledWith('leaderboards')

    clickButton('Settings')
    await act(async () => {
      await new Promise((r) => setTimeout(r, 250))
    })
    expect(host.textContent).toContain('Graphics')
    clickButton('Sound on')
    expect(onSound).toHaveBeenCalledWith(false)

    render(<Leaderboards data="filled" live={false} />)
    expect(host.textContent).toContain('FIRST RUN')
    expect(host.textContent).toContain('Records')

    render(<Credits showCast={true} />)
    expect(host.textContent).toContain('The runners')
    expect(host.textContent).toContain('Thanks for running')
  })

  it('lets RaceSetup configure Classic Gravity, Insane track, AI count 1..7, and map selection', () => {
    let submitted: RaceConfig | null = null
    render(
      <RaceSetup
        mode="solo"
        mapId="first-run"
        aiCount={5}
        difficulty="normal"
        length="standard"
        track="normal"
        rules="classic"
        style="arcade"
        onStart={(c) => {
          submitted = c
        }}
      />,
    )

    clickButton('Classic Gravity')
    const insaneBtn = clickButton(/^Insane$/)
    expect(insaneBtn.className).toContain('bg-danger')
    clickButton('More rivals')
    clickButton('Expert')
    clickButton('Start race')

    expect(submitted).not.toBeNull()
    expect(submitted!.style).toBe('gravity')
    expect(submitted!.skills).toBe(false)
    expect(submitted!.track).toBe('insane')
    expect(submitted!.aiCount).toBe(6)
    expect(submitted!.difficulty).toBe('expert')
  })

  it('renders MultiplayerLobby states and keeps RotatePrompt taps from bubbling to window listeners', async () => {
    render(<MultiplayerLobby state="host" live={false} network="lan" code="K7QF2" players={3} />)
    expect(host.textContent).toContain('K7QF2')
    expect(host.textContent).toContain('Start race')

    // LAN is IP-address based (Wi-Fi / hotspot), not the public broker
    render(<MultiplayerLobby state="start" live={false} network="lan" />)
    expect(host.textContent).toContain('Host IP address (Wi-Fi / hotspot)')
    expect(host.textContent).toContain('192.168.43.1')
    const lanIp = host.querySelector('#lan-ip') as HTMLInputElement
    expect(lanIp).toBeTruthy()
    expect(lanIp.placeholder).toContain('192.168.43.1:9000')

    const behind = vi.fn()
    window.addEventListener('pointerdown', behind)
    render(<RotatePrompt charId="ember" />)
    const dialog = host.querySelector('[role="dialog"]') as HTMLElement
    expect(dialog).toBeTruthy()
    act(() => {
      dialog.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    })
    expect(behind).not.toHaveBeenCalled()
    window.removeEventListener('pointerdown', behind)

    const keyBehind = vi.fn()
    window.addEventListener('keydown', keyBehind)
    act(() => {
      dialog.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true }))
    })
    expect(keyBehind).not.toHaveBeenCalled()
    window.removeEventListener('keydown', keyBehind)

    // Missing screen.orientation.lock falls back to manual instructions instead of silent no-op
    const origRequestFs = document.documentElement.requestFullscreen
    document.documentElement.requestFullscreen = vi.fn().mockResolvedValue(undefined)
    try {
      render(<RotatePrompt charId="ember" />)
      await act(async () => {
        clickButton('Play fullscreen')
        await Promise.resolve()
      })
      expect(host.textContent).toContain('This browser cannot lock the screen')
    } finally {
      document.documentElement.requestFullscreen = origRequestFs
    }
  })

  it('keeps MainMenu Enter/Space from hijacking non-nav buttons and SettingsPanel free of duplicate key labels', () => {
    const onSelect = vi.fn()
    render(<MainMenu demo={false} sound={true} quality="high" charId="ember" onSelect={onSelect} onOpen={vi.fn()} onSound={vi.fn()} />)
    const settingsBtn = Array.from(host.querySelectorAll('button')).find(
      (b) => (b.textContent ?? '').includes('Settings') || b.getAttribute('aria-label') === 'Settings',
    ) as HTMLButtonElement
    expect(settingsBtn).toBeTruthy()
    settingsBtn.focus()
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter', bubbles: true }))
    })
    expect(onSelect).not.toHaveBeenCalled()

    render(<SettingsPanel sound={true} quality="high" onSound={vi.fn()} onQuality={vi.fn()} onClose={vi.fn()} />)
    const flipBtn = Array.from(host.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === 'Change the Flip gravity key')!
    expect(flipBtn.textContent?.trim()).toBe('Space')
    const flipRow = flipBtn.closest('li')!
    expect(flipRow.textContent).not.toContain('Also Space')
  })

  it('auto-pauses offline Race in upright orientation and ignores unpause shortcuts while upright', () => {
    const origMatchMedia = window.matchMedia
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (query: string) => ({
        matches: query.includes('orientation: portrait'),
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }),
    })
    try {
      render(<Race mode="solo" state="playing" />)
      expect(host.textContent).toContain('Paused')
      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true }))
      })
      expect(host.textContent).toContain('Paused')
    } finally {
      Object.defineProperty(window, 'matchMedia', { writable: true, value: origMatchMedia })
    }
  })

  it('gates Results personal bests on live prop and separates Arcade vs Classic Gravity keys', () => {
    const standings = [
      { id: 'you', name: 'Runner', charId: 'ember', isPlayer: true, isAI: false, position: 1, finished: true, finishTime: 32.5, eliminated: false, distance: 400, switches: 20, deaths: 0, points: 0 },
    ]
    // Preview mode must NOT persist personal bests
    render(<Results live={false} mode="solo" mapId="first-run" length="standard" track="normal" style="gravity" time={32.5} standings={standings} />)
    expect(localStorage.getItem('lutangai.best.first-run.standard.normal.gravity')).toBeNull()

    // Live mode writes PB keyed by length.track.style
    render(<Results live={true} mode="solo" mapId="first-run" length="standard" track="normal" style="gravity" time={32.5} standings={standings} />)
    expect(localStorage.getItem('lutangai.best.first-run.standard.normal.gravity')).toBe('32.5')
  })

  it('renders StartSequence and RaceProgress HUD tracker and updates live runner positions', () => {
    const hud: Hud = {
      phase: 'countdown',
      wall: 3,
      overdriveReady: false,
      overdrive: false,
      flash: null,
      lesson: null,
      unlocked: { sprint: true, skill: true },
      danger: false,
      shielded: false,
      skill: 'uppercut',
      skillTarget: null,
      knockedUp: false,
      skills: true,
      photo: false,
      canEmote: true,
      lights: 2,
      time: 0,
      position: 1,
      racers: 2,
      progress: 0.4,
      distance: 100,
      speed: 162,
      dead: false,
      respawnIn: 0,
      finishedPos: null,
      eliminated: false,
      airSwitch: true,
      grounded: true,
      hint: null,
      checkpointAt: 0,
      endless: false,
      perfectAt: -1,
      perfects: 1,
      boost: false,
      ghostGap: null,
      meter: 0.5,
      sprintReady: true,
      sprinting: false,
      slip: false,
      sprintFinish: false,
      rules: 'classic',
      knockIn: null,
      knocked: null,
      chaseGap: null,
      lives: 3,
      maxLives: 3,
      field: [
        { id: 'you', name: 'Runner', charId: 'ember', color: '#E8433F', emote: null, isPlayer: true, isHuman: true, progress: 0.4, dead: false, finished: false, finishTime: null, eliminated: false },
        { id: 'ai-0', name: 'Bolt', charId: 'dash', color: '#2F7BF0', emote: null, isPlayer: false, isHuman: false, progress: 0.3, dead: false, finished: false, finishTime: null, eliminated: false },
      ],
    }

    render(<StartSequence hud={hud} reduce={true} />)
    expect(host.textContent).toContain('2')

    let pushTick: ((t: LiveTick) => void) | null = null
    render(
      <RaceProgress
        hud={hud}
        subscribe={(f) => {
          pushTick = f
          return () => {}
        }}
      />,
    )
    expect(host.textContent).toContain('YOU')
    expect(pushTick).not.toBeNull()
    act(() => {
      pushTick!({
        time: 10,
        kmh: 32,
        progress: 0.55,
        distance: 220,
        field: [
          { id: 'ai-0', progress: 0.65, gap: 15, dead: false, finished: false, eliminated: false },
          { id: 'you', progress: 0.55, gap: 0, dead: false, finished: false, eliminated: false },
        ],
      })
    })
    const aiDot = host.querySelector('[data-id="ai-0"]') as HTMLElement
    expect(aiDot.style.left).toBe('65%')
  })

  it('ensures prototype entry glob resolves all 9 standalone screens', () => {
    const frames = Object.keys(import.meta.glob('../src/*.frame/index.tsx'))
    expect(frames.length).toBeGreaterThanOrEqual(9)
    expect(frames.some((f) => f.includes('mseL9tz4HyKfns3EstwMha'))).toBe(true)
    expect(frames.some((f) => f.includes('jEQySVLXuJDpBhX3W8WPaX'))).toBe(true)
    expect({ ...DEFAULT_CONFIG }.style).toBe('arcade')
  })
})
