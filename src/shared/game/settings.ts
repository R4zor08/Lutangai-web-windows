/**
 * Player settings kept on this device: volumes, vibration, which side the touch
 * buttons sit on, key bindings and colour assist. Read anywhere with getSettings();
 * screens that show them subscribe with useSettings().
 */
import { useEffect, useState } from 'react'

export type Action = 'flip' | 'sprint' | 'skill'

export type Settings = {
  /** 0..1 */
  music: number
  sfx: number
  haptics: boolean
  /** touch buttons on the left, progress on the right */
  leftHanded: boolean
  /** hazards get shape cues as well as colour */
  colourAssist: boolean
  /** your own key for each action, on top of the built-in ones */
  keys: Record<Action, string | null>
}

const KEY = 'lutangai.settings.v1'

const DEFAULTS: Settings = {
  music: 0.8,
  sfx: 1,
  haptics: true,
  leftHanded: false,
  colourAssist: false,
  keys: { flip: null, sprint: null, skill: null },
}

/** Keys that always work, so a bad rebind can never lock you out. */
export const BUILT_IN: Record<Action, string[]> = {
  flip: ['Space', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyS', 'Enter'],
  sprint: ['ShiftLeft', 'ShiftRight', 'KeyD', 'ArrowRight'],
  skill: ['KeyE', 'KeyF'],
}

export const ACTION_LABEL: Record<Action, string> = { flip: 'Flip gravity', sprint: 'Sprint', skill: 'Skill' }

let cache: Settings | null = null
const listeners = new Set<(s: Settings) => void>()

export function getSettings(): Settings {
  if (cache) return cache
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null
    const s = raw ? (JSON.parse(raw) as Partial<Settings>) : {}
    cache = { ...DEFAULTS, ...s, keys: { ...DEFAULTS.keys, ...(s.keys ?? {}) } }
  } catch {
    cache = { ...DEFAULTS }
  }
  return cache
}

export function setSettings(patch: Partial<Settings>) {
  cache = { ...getSettings(), ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify(cache))
  } catch {
    // storage blocked: keep it for this session
  }
  for (const l of listeners) l(cache)
}

export function useSettings(): Settings {
  const [s, set] = useState(getSettings)
  useEffect(() => {
    listeners.add(set)
    return () => {
      listeners.delete(set)
    }
  }, [])
  return s
}

/** Which action a key press fires: your own binding first, then the built-in keys. */
export function actionFor(code: string): Action | null {
  const k = getSettings().keys
  for (const a of ['flip', 'sprint', 'skill'] as Action[]) if (k[a] === code) return a
  for (const a of ['flip', 'sprint', 'skill'] as Action[]) {
    // a built-in key you bound to something else belongs to that now
    if (BUILT_IN[a].includes(code) && !Object.values(k).includes(code)) return a
  }
  return null
}

/** "KeyJ" → "J", "ShiftLeft" → "Shift", for showing a binding. */
export function keyName(code: string | null): string {
  if (!code) return '—'
  if (code.startsWith('Key')) return code.slice(3)
  if (code.startsWith('Digit')) return code.slice(5)
  if (code.startsWith('Arrow')) return code.slice(5) + ' arrow'
  if (code.startsWith('Shift')) return 'Shift'
  if (code.startsWith('Control')) return 'Ctrl'
  if (code.startsWith('Alt')) return 'Alt'
  return code
}

/** The key shown on a button: your own, or the first built-in one. */
export function primaryKey(a: Action): string {
  return keyName(getSettings().keys[a] ?? BUILT_IN[a][0])
}

/** A short buzz on phones that support it, when vibration is on. */
export function buzz(pattern: number | number[]) {
  if (!getSettings().haptics || typeof navigator === 'undefined' || !('vibrate' in navigator)) return
  try {
    navigator.vibrate(pattern)
  } catch {
    // some browsers throw without a user gesture
  }
}

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}
