import { ATLAS, FRAME, PIVOT } from '../assets/characters'

/* ---------- image cache ------------------------------------------------------ */

const images = new Map<string, HTMLImageElement>()
const listeners = new Set<() => void>()

/** Returns a decoded image, or null while it loads. Loads lazily, once. */
export function getImage(src: string): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null
  let img = images.get(src)
  if (!img) {
    img = new Image()
    img.decoding = 'async'
    img.onload = () => listeners.forEach((f) => f())
    img.src = src
    images.set(src, img)
  }
  return img.complete && img.naturalWidth > 0 ? img : null
}

/** Called whenever any cached image finishes loading. */
export function onImagesLoaded(f: () => void) {
  listeners.add(f)
  return () => {
    listeners.delete(f)
  }
}

export function preloadCharacters(ids: string[]) {
  for (const id of ids) if (ATLAS[id]) getImage(ATLAS[id])
}

/**
 * Loads every listed image and reports real progress, 0..1. Failed images count
 * as done so a missing file can never hang the loading screen.
 */
export function preloadAll(srcs: string[], onProgress: (p: number) => void): () => void {
  let done = 0
  let cancelled = false
  const total = srcs.length || 1
  const tick = () => {
    done++
    if (!cancelled) onProgress(Math.min(1, done / total))
  }
  if (srcs.length === 0) onProgress(1)
  for (const src of srcs) {
    getImage(src)
    const img = images.get(src)
    if (!img) {
      tick()
      continue
    }
    if (img.complete && img.naturalWidth > 0) {
      tick()
      continue
    }
    const prevLoad = img.onload
    img.onload = (e) => {
      if (typeof prevLoad === 'function') prevLoad.call(img, e)
      tick()
    }
    img.onerror = () => tick()
  }
  return () => {
    cancelled = true
  }
}

/* ---------- animation ------------------------------------------------------------ */

export type Pose = 'run' | 'idle' | 'ready' | 'flip' | 'fall' | 'land' | 'dead' | 'victory' | 'hit' | 'respawn'

export type FrameSpec = { frame: number; invert: boolean; squashX: number; squashY: number; lift: number; rot: number }

/**
 * Picks the atlas frame for a pose. `t` is the runner's animation clock in seconds,
 * `flipAge` frames since its last gravity switch, `rate` scales the run cycle with speed.
 *
 * Every pose uses the nine official frames of the character's atlas (0 stance, 1–6 run,
 * 7 switch, 8 tumble). Where the sheet has no dedicated frame (land, collision, respawn,
 * victory) the pose is built from the nearest real frame with squash, lift and rotation,
 * never a drawn shape. Transforms are art-only: the 12 × 18 hitbox never changes.
 */
export function frameFor(pose: Pose, t: number, flipAge = 99, rate = 1): FrameSpec {
  const base: FrameSpec = { frame: 0, invert: false, squashX: 1, squashY: 1, lift: 0, rot: 0 }
  switch (pose) {
    case 'run': {
      // six-pose cycle from the sheet: contact, down, pass, up, contact, pass
      const i = Math.floor(t * 14 * rate) % 6
      return { ...base, frame: 1 + i, lift: i === 2 || i === 5 ? 0.6 : 0 }
    }
    case 'idle': {
      const b = Math.sin(t * 4.2)
      return { ...base, frame: 0, squashY: 1 + b * 0.015, squashX: 1 - b * 0.01 }
    }
    case 'ready': {
      // a set crouch on the stance frame, rocking onto the push-off frame on the beat
      const k = Math.floor(t * 4) % 2
      const sway = Math.sin(t * 8) * 0.012
      return { ...base, frame: k ? 4 : 0, squashY: (k ? 0.95 : 0.985) + sway, squashX: (k ? 1.04 : 1.01) - sway }
    }
    case 'flip':
      // turnover: tumble frame drawn the old way up with a quarter twist, then the switch pose
      if (flipAge < 6) return { ...base, frame: 8, invert: true, rot: (1 - flipAge / 6) * 0.35 }
      return { ...base, frame: 7, squashY: flipAge < 9 ? 1.06 : 1, squashX: flipAge < 9 ? 0.95 : 1 }
    case 'fall':
      // still riding the switch for a moment, then the airborne stride, stretched slightly
      return { ...base, frame: flipAge < 22 ? 7 : 3, squashY: flipAge < 22 ? 1 : 1.03, squashX: flipAge < 22 ? 1 : 0.98 }
    case 'land': {
      // impact squash on the push-off frame, recovering into the first stride (land: 4 → 1)
      const k = Math.min(1, Math.max(0, (flipAge - 10) / 6))
      return { ...base, frame: k < 0.5 ? 4 : 1, squashY: 0.88 + 0.12 * k, squashX: 1.1 - 0.1 * k }
    }
    case 'hit':
      // collision: thrown back on the switch frame, shaking
      return { ...base, frame: 7, rot: -0.18 + Math.sin(t * 40) * 0.12, squashX: 0.96 }
    case 'dead':
      return { ...base, frame: 8, rot: t * 9 }
    case 'respawn': {
      // back at the checkpoint: the stance frame settles from a stretch, like dropping in
      const s = Math.sin(t * 22) * 0.05
      return { ...base, frame: 0, squashY: 1.04 + s, squashX: 0.97 - s }
    }
    case 'victory': {
      // a celebration hop with a little spin on the way up
      const hop = Math.abs(Math.sin(t * 5.5))
      return { ...base, frame: hop > 0.55 ? 7 : 0, lift: hop * 6, rot: hop > 0.55 ? Math.sin(t * 11) * 0.08 : 0, squashY: hop < 0.15 ? 0.94 : 1, squashX: hop < 0.15 ? 1.05 : 1 }
    }
  }
}

/* ---------- drawing --------------------------------------------------------------- */

/**
 * Draws one character frame with its feet at (footX, footY).
 * `size` is the drawn cell edge in canvas units (the 128px master scales to it).
 * `flipped` runs on the ceiling: mirrored vertically, still facing right.
 */
/** The outfit your own runner wears, applied wherever that runner is drawn. */
const worn = { charId: '', filter: '' }
export function wearOutfit(charId: string, filter: string) {
  if (worn.charId === charId && worn.filter === filter) return
  worn.charId = charId
  worn.filter = filter
  listeners.forEach((f) => f())
}

export function drawCharacter(
  ctx: CanvasRenderingContext2D,
  charId: string,
  footX: number,
  footY: number,
  size: number,
  spec: FrameSpec,
  flipped: boolean,
  alpha = 1,
  fallbackColor = '#ffffff',
  /** a CSS filter for an outfit; leave it out to use the outfit your runner wears */
  filter?: string,
) {
  const img = getImage(ATLAS[charId] ?? ATLAS.ember)
  const f = filter ?? (worn.charId === charId ? worn.filter : '')
  const s = size / FRAME
  ctx.save()
  ctx.globalAlpha *= alpha
  ctx.translate(footX, footY)
  const upsideDown = flipped !== spec.invert
  if (upsideDown) ctx.scale(1, -1)
  ctx.translate(0, -spec.lift * s * 4)
  if (spec.rot) {
    ctx.translate(0, -size * 0.38)
    ctx.rotate(spec.rot)
    ctx.translate(0, size * 0.38)
  }
  ctx.scale(spec.squashX, spec.squashY)
  if (img) {
    const smooth = ctx.imageSmoothingEnabled
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    if (f) ctx.filter = f
    ctx.drawImage(img, spec.frame * FRAME, 0, FRAME, FRAME, -PIVOT.x * s, -PIVOT.y * s, FRAME * s, FRAME * s)
    ctx.imageSmoothingEnabled = smooth
  } else {
    // still loading: a soft silhouette in the character colour, never a blank
    ctx.fillStyle = fallbackColor
    ctx.globalAlpha *= 0.5
    ctx.beginPath()
    ctx.ellipse(0, -size * 0.52, size * 0.2, size * 0.2, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillRect(-size * 0.12, -size * 0.36, size * 0.24, size * 0.34)
  }
  ctx.restore()
}
