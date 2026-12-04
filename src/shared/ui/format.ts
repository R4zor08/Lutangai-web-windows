/**
 * Small display helpers every screen shares. Before Phase 1 each screen kept its own
 * copy of these; they were identical, so they live here now.
 */

/** The ease-out curve every screen transition and panel uses. */
export const EASE = [0.23, 1, 0.32, 1] as const

/** A race clock: 83.456 → "01:23.45". */
export function formatRaceTime(t: number) {
  const m = Math.floor(t / 60)
  const s = Math.floor(t % 60)
  const cs = Math.floor((t * 100) % 100)
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`
}

/** A best time in the menu: 83.456 → "1:23.5". */
export function formatBestTime(t: number) {
  const m = Math.floor(t / 60)
  const s = (t % 60).toFixed(1).padStart(4, '0')
  return `${m}:${s}`
}

/** The suffix for a place: 1 → "st", 2 → "nd", 11 → "th". */
export function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return s[(v - 20) % 10] || s[v] || s[0]
}

/** Matches the `@custom-variant upright` CSS rule in index.css. */
export const UPRIGHT_MEDIA = '(orientation: portrait) and (max-width: 600px), (orientation: portrait) and (pointer: coarse) and (max-width: 1400px)'

export function isUpright(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.(UPRIGHT_MEDIA)?.matches
}

