/** Tiny WebAudio sound kit: square-wave arcade blips, no assets to load. */
import { getSettings } from './settings'

let ctx: AudioContext | null = null
let enabled = true

type Bus = 'music' | 'sfx'

export function setSoundEnabled(on: boolean) {
  enabled = on
}

function ac(): AudioContext | null {
  if (!enabled || typeof window === 'undefined') return null
  if (!ctx) {
    const C = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!C) return null
    try {
      ctx = new C()
    } catch {
      return null
    }
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  return ctx
}

function tone(freq: number, dur: number, type: OscillatorType = 'square', vol = 0.04, to?: number, delay = 0, bus: Bus = 'sfx') {
  const level = getSettings()[bus]
  if (level <= 0) return
  vol *= level
  const a = ac()
  if (!a) return
  const t0 = a.currentTime + delay
  const o = a.createOscillator()
  const g = a.createGain()
  o.type = type
  o.frequency.setValueAtTime(freq, t0)
  if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur)
  g.gain.setValueAtTime(vol, t0)
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  o.connect(g)
  g.connect(a.destination)
  o.start(t0)
  o.stop(t0 + dur + 0.02)
}

/**
 * The race beat: a kick and a bass line scheduled on the fly. Its tempo follows the
 * race: 132 bpm running, 156 sprinting, 172 in Overdrive. Call tick every frame.
 */
const BASS = [55, 55, 65.4, 55, 73.4, 55, 65.4, 82.4]
export const music = {
  beat: 0,
  acc: 0,
  tick(dt: number, intensity: 0 | 1 | 2, slow = false) {
    const bpm = (intensity === 2 ? 172 : intensity === 1 ? 156 : 132) * (slow ? 0.5 : 1)
    this.acc += dt
    const step = 60 / bpm / 2
    if (this.acc < step) return
    this.acc = Math.min(this.acc - step, step)
    const i = this.beat++ % 8
    if (i % 2 === 0) tone(120, 0.09, 'triangle', 0.05, 42, 0, 'music')
    tone(BASS[i] * (intensity === 2 ? 2 : 1), step * 0.9, 'square', 0.012, undefined, 0, 'music')
    if (intensity > 0 && i % 2 === 1) tone(3200, 0.02, 'square', 0.008, undefined, 0, 'music')
  },
  reset() {
    this.beat = 0
    this.acc = 0
  },
}

export const sfx = {
  click: () => tone(720, 0.05, 'square', 0.025),
  /** a peak section is coming up */
  danger: () => {
    tone(330, 0.09, 'square', 0.035)
    tone(330, 0.09, 'square', 0.035, undefined, 0.14)
  },
  /** a tutorial goal checked off */
  lesson: () => {
    tone(784, 0.07, 'triangle', 0.04)
    tone(1175, 0.16, 'triangle', 0.04, 1568, 0.07)
  },
  switch: () => tone(480, 0.08, 'square', 0.03, 820),
  land: () => tone(130, 0.05, 'triangle', 0.05),
  death: () => tone(320, 0.32, 'sawtooth', 0.04, 55),
  beep: () => tone(440, 0.16, 'square', 0.04),
  go: () => tone(880, 0.32, 'square', 0.045),
  sprint: () => tone(220, 0.22, 'sawtooth', 0.035, 660),
  pad: () => tone(660, 0.08, 'triangle', 0.035, 990),
  knockout: () => {
    tone(520, 0.1, 'square', 0.04)
    tone(260, 0.2, 'square', 0.04, undefined, 0.1)
  },
  perfect: () => {
    tone(990, 0.06, 'square', 0.035)
    tone(1480, 0.14, 'triangle', 0.04, 1980, 0.05)
  },
  checkpoint: () => {
    tone(880, 0.07, 'triangle', 0.04)
    tone(1320, 0.1, 'triangle', 0.04, undefined, 0.07)
  },
  overdrive: () => {
    tone(110, 0.4, 'sawtooth', 0.04, 880)
    tone(440, 0.25, 'square', 0.03, 1320, 0.12)
  },
  chain: () => tone(1320, 0.07, 'square', 0.03, 1760),
  sling: () => {
    tone(300, 0.12, 'sawtooth', 0.035, 1200)
    tone(1200, 0.1, 'triangle', 0.03, undefined, 0.1)
  },
  bump: () => tone(160, 0.1, 'square', 0.05, 80),
  emote: () => tone(1046, 0.08, 'triangle', 0.03, 1568),
  orb: () => {
    tone(780, 0.06, 'triangle', 0.035, 1170)
    tone(1560, 0.08, 'triangle', 0.03, undefined, 0.06)
  },
  uppercut: () => {
    tone(140, 0.08, 'square', 0.05, 90)
    tone(400, 0.18, 'sawtooth', 0.035, 1400, 0.04)
  },
  quake: () => {
    tone(70, 0.3, 'sawtooth', 0.05, 40)
    tone(220, 0.12, 'square', 0.035, 110)
  },
  knocked: () => {
    tone(600, 0.06, 'square', 0.045)
    tone(900, 0.24, 'triangle', 0.035, 300, 0.05)
  },
  photo: () => {
    tone(2200, 0.03, 'square', 0.04)
    tone(180, 0.6, 'triangle', 0.04, 90, 0.03)
  },
  finish: () => {
    tone(660, 0.12, 'square', 0.04)
    tone(880, 0.12, 'square', 0.04, undefined, 0.12)
    tone(1320, 0.3, 'square', 0.04, undefined, 0.24)
  },
}
