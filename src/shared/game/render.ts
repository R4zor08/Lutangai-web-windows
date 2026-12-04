import { CEIL_Y, CHUNK_W, FLOOR_Y, RUNNER_H, RUNNER_W, START_LINE_X, VIEW_H, VIEW_W } from './constants'
import type { FxKind, MapTheme } from './data'
import type { Level } from './level'
import { moverY, spikeCycle, type Rect, type Spike } from './physics'
import { getSettings } from './settings'
import { drawCharacter, frameFor, getImage, type Pose } from './sprites'

const INK = '#11151B'
const YELLOW = '#FFC928'

// ---------- runner sprite ------------------------------------------------------

export type { Pose } from './sprites'

/** Drawn cell edge for a runner: the chibi body stands ~1.4× the 18-unit hitbox, as on the sheet. */
export const RUNNER_SPRITE = 34

/**
 * Draws a character from its extracted atlas with its feet on the hitbox's
 * running surface: the floor side at (x, y + RUNNER_H), or the ceiling side when flipped.
 * Every character shares the same 12×18 hitbox; the art is cosmetic.
 */
export function drawRunner(
  ctx: CanvasRenderingContext2D,
  charId: string,
  x: number,
  y: number,
  t: number,
  pose: Pose,
  flipped: boolean,
  alpha = 1,
  flipAge = 99,
  fallbackColor = '#ffffff',
) {
  const footX = x + RUNNER_W / 2
  const footY = flipped ? y : y + RUNNER_H
  // soft contact shadow on the surface it runs along
  if (pose === 'run' || pose === 'idle' || pose === 'ready' || pose === 'land') {
    ctx.save()
    ctx.globalAlpha = 0.28 * alpha
    ctx.fillStyle = INK
    ctx.beginPath()
    ctx.ellipse(footX, footY, 8, 1.6, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
  drawCharacter(ctx, charId, footX, footY, RUNNER_SPRITE, frameFor(pose, t, flipAge), flipped, alpha, fallbackColor)
}

// ---------- background -----------------------------------------------------------

function noise(i: number, salt: number) {
  const s = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453
  return s - Math.floor(s)
}

export function drawBackground(ctx: CanvasRenderingContext2D, camX: number, theme: MapTheme, quality: 'low' | 'medium' | 'high') {
  ctx.fillStyle = theme.sky
  ctx.fillRect(0, 0, VIEW_W, VIEW_H)
  const img = theme.bg ? getImage(theme.bg) : null
  if (img) {
    drawPainted(ctx, img, camX, quality)
    ctx.fillStyle = theme.haze
    ctx.fillRect(0, 0, VIEW_W, VIEW_H)
    return
  }
  if (quality === 'low') return
  drawProcedural(ctx, camX, theme, quality)
}

/**
 * The painted map backdrop, scaled to the view height and scrolled at a slow
 * parallax. Alternate tiles are mirrored so the seam always matches itself,
 * which keeps a 40-chunk track continuous.
 */
function drawPainted(ctx: CanvasRenderingContext2D, img: HTMLImageElement, camX: number, quality: 'low' | 'medium' | 'high') {
  const h = VIEW_H
  const w = Math.round((img.naturalWidth / img.naturalHeight) * h)
  const p = camX * (quality === 'low' ? 0 : 0.14)
  const first = Math.floor(p / w)
  const smooth = ctx.imageSmoothingEnabled
  ctx.imageSmoothingEnabled = true
  for (let i = first; i * w - p < VIEW_W; i++) {
    const x = Math.round(i * w - p)
    if (i % 2 === 0) {
      ctx.drawImage(img, x, 0, w + 1, h)
    } else {
      ctx.save()
      ctx.translate(x + w, 0)
      ctx.scale(-1, 1)
      ctx.drawImage(img, 0, 0, w + 1, h)
      ctx.restore()
    }
  }
  ctx.imageSmoothingEnabled = smooth
}

function drawProcedural(ctx: CanvasRenderingContext2D, camX: number, theme: MapTheme, quality: 'low' | 'medium' | 'high') {
  // far mountains
  ctx.fillStyle = theme.far
  const p1 = camX * 0.12
  ctx.beginPath()
  ctx.moveTo(0, VIEW_H)
  const step = 24
  const start = Math.floor(p1 / step) - 1
  for (let i = start; i < start + VIEW_W / step + 3; i++) {
    const h = 120 + noise(i, 1) * 70 + Math.sin(i * 0.35) * 30
    ctx.lineTo(i * step - p1, VIEW_H - h)
  }
  ctx.lineTo(VIEW_W, VIEW_H)
  ctx.fill()
  // mid industrial skyline + scaffolding
  const p2 = camX * 0.3
  const bw = 40
  const s2 = Math.floor(p2 / bw) - 1
  for (let i = s2; i < s2 + VIEW_W / bw + 3; i++) {
    const n = noise(i, 7)
    if (n < 0.25) continue
    const h = 60 + n * 110
    const x = i * bw - p2
    ctx.fillStyle = theme.mid
    ctx.fillRect(x, VIEW_H - h - 40, bw - 6, h + 40)
    if (quality === 'high' && n > 0.7) {
      // scaffolding tower
      ctx.strokeStyle = theme.mid
      ctx.lineWidth = 2
      ctx.beginPath()
      const tx = x + bw / 2
      const top = VIEW_H - h - 70
      ctx.moveTo(tx - 6, VIEW_H - h - 40)
      ctx.lineTo(tx - 6, top)
      ctx.moveTo(tx + 6, VIEW_H - h - 40)
      ctx.lineTo(tx + 6, top)
      for (let k = top; k < VIEW_H - h - 40; k += 10) {
        ctx.moveTo(tx - 6, k)
        ctx.lineTo(tx + 6, k + 10)
      }
      ctx.stroke()
    }
    if (quality === 'high' && n > 0.5) {
      ctx.fillStyle = theme.sky
      for (let wy = VIEW_H - h - 30; wy < VIEW_H - 60; wy += 14) ctx.fillRect(x + 6, wy, 4, 4)
    }
  }
}

// ---------- platforms ------------------------------------------------------------

/**
 * One platform. `joinL` / `joinR` mark an end that runs straight on into the same surface
 * in the next section: no outline is drawn there, so section seams are invisible.
 */
function drawSolid(ctx: CanvasRenderingContext2D, r: Rect, sx: number, theme: MapTheme, hazard: boolean, joinL = false, joinR = false) {
  const x = Math.round(r.x - sx)
  const y = Math.round(r.y)
  const w = r.w
  const h = r.h
  ctx.fillStyle = theme.platDark
  ctx.fillRect(x, y, w, h)
  ctx.fillStyle = theme.plat
  ctx.fillRect(x + (joinL ? 0 : 1), y + 1, w - (joinL ? 0 : 1) - (joinR ? 0 : 1), h - 2)
  drawTexture(ctx, x, y, w, h, Math.round(r.x), theme, joinL, joinR)
  const isFloor = y > 150
  const isCeil = y + h < 210 && y < 0
  const showTop = hazard || isFloor || !isCeil
  const showBot = hazard || isCeil || !isFloor
  // highlight on the running surface(s)
  ctx.fillStyle = theme.platHi
  if (showTop) ctx.fillRect(x, y, w, 2)
  if (showBot) ctx.fillRect(x, y + h - 2, w, 2)
  ctx.fillStyle = INK
  if (showTop) ctx.fillRect(x, y + 2, w, 1)
  if (showBot) ctx.fillRect(x, y + h - 3, w, 1)
  // edge outline, only where the platform really ends
  ctx.fillStyle = INK
  if (!joinL) ctx.fillRect(x, y, 1, h)
  if (!joinR) ctx.fillRect(x + w - 1, y, 1, h)
  if (hazard) {
    const band = y + 4
    for (let k = 0; k < w; k += 8) {
      ctx.fillStyle = (k / 8) % 2 === 0 ? YELLOW : INK
      ctx.fillRect(x + k, band, 8, 4)
    }
  }
  // bolts, on a world grid so the spacing carries on across a seam
  ctx.fillStyle = theme.platDark
  for (let k = (((8 - Math.round(r.x)) % 32) + 32) % 32; k < w; k += 32) {
    if (showTop && !hazard) ctx.fillRect(x + k, y + 6, 2, 2)
    if (showBot) ctx.fillRect(x + k, y + h - 8, 2, 2)
  }
}

/**
 * The surface material of each map, matched to its painted backdrop: poured
 * concrete, riveted rust, stone courses, cracked ruins, steel tread, violet glow.
 * Keyed to world x so the pattern scrolls with the platform instead of shimmering.
 */
function drawTexture(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, wx: number, theme: MapTheme, joinL = false, joinR = false) {
  const inner = { x: x + (joinL ? 0 : 1), y: y + 3, w: w - (joinL ? 0 : 1) - (joinR ? 0 : 1), h: h - 6 }
  if (inner.w <= 0 || inner.h <= 0) return
  ctx.save()
  ctx.beginPath()
  ctx.rect(inner.x, inner.y, inner.w, inner.h)
  ctx.clip()
  const t0 = Math.floor(wx / 8)
  const t1 = Math.ceil((wx + w) / 8)
  const seam32 = (((-wx) % 32) + 32) % 32
  switch (theme.style) {
    case 'concrete': {
      ctx.fillStyle = theme.seam
      for (let k = seam32; k < w; k += 32) ctx.fillRect(x + k, y + 2, 1, h - 4)
      // aggregate speckle
      ctx.fillStyle = theme.platDark
      for (let i = t0; i < t1; i++) {
        for (let j = 0; j < h; j += 6) {
          const n = noise(i * 31 + j, 2)
          if (n > 0.72) ctx.fillRect(x + i * 8 - wx + Math.floor(n * 7), y + j + 3, 1, 1)
        }
      }
      break
    }
    case 'rust': {
      // riveted plates with rust running down from the seams
      for (let i = Math.floor(wx / 24); i * 24 < wx + w; i++) {
        const px = x + i * 24 - wx
        ctx.fillStyle = theme.seam
        ctx.fillRect(px, y, 1, h)
        const n = noise(i, 4)
        ctx.globalAlpha = 0.55
        ctx.fillStyle = theme.platDark
        ctx.fillRect(px + 2 + Math.floor(n * 14), y + 3, 2, Math.min(h - 6, 4 + Math.floor(n * 14)))
        ctx.globalAlpha = 0.35
        ctx.fillStyle = theme.platHi
        ctx.fillRect(px + 1, y + 3, 1, h - 6)
        ctx.globalAlpha = 1
      }
      break
    }
    case 'stone': {
      // running-bond courses
      ctx.fillStyle = theme.seam
      let row = 0
      for (let j = 3; j < h; j += 7, row++) {
        ctx.fillRect(x, y + j, w, 1)
        const off = row % 2 ? 8 : 0
        for (let k = (((-(wx + off)) % 16) + 16) % 16; k < w; k += 16) ctx.fillRect(x + k, y + j, 1, 7)
      }
      break
    }
    case 'ruins': {
      ctx.fillStyle = theme.seam
      for (let k = seam32; k < w; k += 32) ctx.fillRect(x + k, y + 2, 1, h - 4)
      // cracks
      ctx.fillStyle = theme.platDark
      for (let i = Math.floor(wx / 20); i * 20 < wx + w; i++) {
        const n = noise(i, 6)
        if (n < 0.45) continue
        let cx = x + i * 20 - wx + Math.floor(n * 10)
        let cy = y + 3
        for (let s = 0; s < 6 + n * 6 && cy < y + h - 3; s++) {
          ctx.fillRect(cx, cy, 1, 2)
          cx += noise(i * 7 + s, 8) > 0.5 ? 1 : -1
          cy += 2
        }
      }
      break
    }
    case 'steel': {
      // diamond tread
      ctx.fillStyle = theme.platHi
      ctx.globalAlpha = 0.35
      for (let i = t0; i < t1; i++) {
        for (let j = 4, r = 0; j < h - 2; j += 5, r++) {
          const px = x + i * 8 - wx + (r % 2 ? 4 : 0)
          ctx.fillRect(px, y + j, 2, 1)
          ctx.fillRect(px + 1, y + j + 1, 2, 1)
        }
      }
      ctx.globalAlpha = 1
      ctx.fillStyle = theme.seam
      for (let k = seam32; k < w; k += 32) ctx.fillRect(x + k, y + 2, 1, h - 4)
      break
    }
    case 'violet': {
      ctx.fillStyle = theme.seam
      for (let k = seam32; k < w; k += 32) ctx.fillRect(x + k, y + 2, 1, h - 4)
      // glowing conduit
      const mid = y + Math.floor(h / 2)
      ctx.fillStyle = '#C9B8FF'
      ctx.globalAlpha = 0.5
      ctx.fillRect(x, mid, w, 1)
      ctx.globalAlpha = 0.18
      ctx.fillRect(x, mid - 1, w, 3)
      ctx.globalAlpha = 1
      break
    }
  }
  ctx.restore()
}

function drawSpikes(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, dir: 'up' | 'down') {
  const n = Math.max(1, Math.round(w / 8))
  const sw = w / n
  for (let i = 0; i < n; i++) {
    const bx = x + i * sw
    ctx.beginPath()
    if (dir === 'up') {
      ctx.moveTo(bx, y + h)
      ctx.lineTo(bx + sw / 2, y)
      ctx.lineTo(bx + sw, y + h)
    } else {
      ctx.moveTo(bx, y)
      ctx.lineTo(bx + sw / 2, y + h)
      ctx.lineTo(bx + sw, y)
    }
    ctx.closePath()
    ctx.fillStyle = '#DDE3EA'
    ctx.fill()
    ctx.strokeStyle = INK
    ctx.lineWidth = 1
    ctx.stroke()
  }
}

/** Pop-up spikes: a red slot in the surface that flashes before the spikes punch out. */
function drawPopSpikes(ctx: CanvasRenderingContext2D, s: Spike, x: number, t: number) {
  const { u, out } = spikeCycle(s, t)
  const on = s.on ?? 0.5
  const base = s.dir === 'up' ? s.y + s.h : s.y
  // the slot they live in
  ctx.fillStyle = INK
  ctx.fillRect(x, s.dir === 'up' ? base - 2 : base, s.w, 2)
  if (out) {
    // punch out fast over the first slice of the cycle
    const k = Math.min(1, u / Math.max(0.01, on * 0.15))
    const h = Math.max(2, Math.round(s.h * k))
    drawSpikes(ctx, x, s.dir === 'up' ? base - h : base, s.w, h, s.dir)
    return
  }
  // warning: blinks red in the last quarter before they rise
  const warn = u > 0.75 && Math.floor(t * 14) % 2 === 0
  ctx.fillStyle = warn ? '#E84B4B' : '#5A2A2A'
  for (let k = 2; k < s.w - 2; k += 8) ctx.fillRect(x + k + 1, s.dir === 'up' ? base - 3 : base + 1, 4, 2)
  // colour assist: the warning as a shape too, tips peeking out and a ! sign over the slot
  if (getSettings().colourAssist && u > 0.5) {
    const peek = Math.max(1, Math.round(3 * ((u - 0.5) / 0.5)))
    drawSpikes(ctx, x, s.dir === 'up' ? base - peek : base, s.w, peek, s.dir)
    const cx = Math.round(x + s.w / 2)
    const sy = s.dir === 'up' ? base - 20 : base + 8
    ctx.fillStyle = INK
    ctx.beginPath()
    ctx.moveTo(cx, sy)
    ctx.lineTo(cx + 6, sy + 11)
    ctx.lineTo(cx - 6, sy + 11)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = '#FFFFFF'
    ctx.fillRect(cx - 1, sy + 3, 2, 4)
    ctx.fillRect(cx - 1, sy + 8, 2, 2)
  }
}

/** Yellow chevrons set into the running surface, pointing the way. */
function drawPad(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, g: 1 | -1, t: number) {
  const top = g === 1 ? y - 1 : y - 3
  ctx.fillStyle = INK
  ctx.fillRect(x, top, w, 4)
  const lit = Math.floor(t * 10) % 4
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i === lit ? '#FFFFFF' : YELLOW
    const cx = x + 6 + i * 14
    ctx.fillRect(cx, top + 1, 3, 2)
    ctx.fillRect(cx + 3, top + 1, 2, 2)
    ctx.fillRect(cx + 5, top + 1, 2, 2)
  }
}

/** A skill orb: an outlined diamond that bobs over its surface. Run through it for a knock-up skill. */
export function drawOrb(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
  const cx = Math.round(x)
  const cy = Math.round(y + Math.sin(t * 5 + x * 0.01) * 1.5)
  const pulse = Math.floor(t * 6) % 2 === 0
  ctx.save()
  // outline, fill, then a lit core
  for (const [r, c] of [
    [8, INK],
    [6, '#5FE1FF'],
    [3, pulse ? '#FFFFFF' : '#C8F6FF'],
  ] as const) {
    ctx.fillStyle = c
    ctx.beginPath()
    ctx.moveTo(cx, cy - r)
    ctx.lineTo(cx + r, cy)
    ctx.lineTo(cx, cy + r)
    ctx.lineTo(cx - r, cy)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()
}

/** Uppercut: a streak from the caster to whoever it launched, and a burst under them. */
export function drawUppercut(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, g: 1 | -1, age: number, color: string) {
  const k = age / 0.3
  if (k >= 1) return
  ctx.save()
  ctx.globalAlpha = 1 - k
  ctx.strokeStyle = color
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(x0, y0)
  ctx.lineTo(x0 + (x1 - x0) * Math.min(1, k * 3), y0 + (y1 - y0) * Math.min(1, k * 3))
  ctx.stroke()
  // three chevrons rising off the surface the target was thrown from
  ctx.fillStyle = '#FFFFFF'
  for (let i = 0; i < 3; i++) {
    const cy = y1 - g * (6 + i * 7 + k * 14)
    ctx.beginPath()
    ctx.moveTo(x1 - 5, cy + g * 3)
    ctx.lineTo(x1, cy - g * 2)
    ctx.lineTo(x1 + 5, cy + g * 3)
    ctx.lineTo(x1, cy)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()
}

/** Quake: a shock ring running out along the caster's surface. */
export function drawQuake(ctx: CanvasRenderingContext2D, x: number, y: number, range: number, age: number, color: string) {
  const k = age / 0.3
  if (k >= 1) return
  const ease = 1 - Math.pow(1 - k, 3)
  ctx.save()
  ctx.globalAlpha = 1 - k
  ctx.strokeStyle = color
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.ellipse(x, y, Math.max(1, range * ease), 6 + 10 * ease, 0, 0, Math.PI * 2)
  ctx.stroke()
  ctx.strokeStyle = '#FFFFFF'
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.restore()
}

/** Little stars circling a runner who has been knocked up. */
export function drawDizzy(ctx: CanvasRenderingContext2D, cx: number, headY: number, t: number) {
  ctx.save()
  for (let i = 0; i < 3; i++) {
    const a = t * 9 + (i * Math.PI * 2) / 3
    ctx.fillStyle = i === 0 ? YELLOW : '#FFFFFF'
    ctx.fillRect(Math.round(cx + Math.cos(a) * 8) - 1, Math.round(headY + Math.sin(a) * 2.5) - 1, 3, 3)
  }
  ctx.restore()
}

/** A shimmering band across the whole track that flips gravity for you. */
function drawZone(ctx: CanvasRenderingContext2D, x: number, w: number, t: number) {
  ctx.save()
  ctx.globalAlpha = 0.22
  ctx.fillStyle = '#C9B8FF'
  ctx.fillRect(x, CEIL_Y, w, FLOOR_Y - CEIL_Y)
  ctx.globalAlpha = 0.9
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(x, CEIL_Y, 1, FLOOR_Y - CEIL_Y)
  ctx.fillRect(x + w - 1, CEIL_Y, 1, FLOOR_Y - CEIL_Y)
  // arrows drifting both ways: gravity is about to turn
  const off = (t * 40) % 24
  ctx.fillStyle = '#FFFFFF'
  for (let y = CEIL_Y + off; y < FLOOR_Y; y += 24) {
    const up = Math.floor((y - CEIL_Y) / 24) % 2 === 0
    const cx = x + w / 2
    ctx.beginPath()
    if (up) {
      ctx.moveTo(cx - 4, y + 4)
      ctx.lineTo(cx + 4, y + 4)
      ctx.lineTo(cx, y - 1)
    } else {
      ctx.moveTo(cx - 4, y - 1)
      ctx.lineTo(cx + 4, y - 1)
      ctx.lineTo(cx, y + 4)
    }
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()
}

/** Camera chase: the danger wall closing in from the left. */
export function drawChaseWall(ctx: CanvasRenderingContext2D, sx: number, t: number) {
  if (sx < -20) return
  ctx.save()
  ctx.globalAlpha = 0.55
  ctx.fillStyle = '#E84B4B'
  ctx.fillRect(0, 0, Math.min(VIEW_W, sx), VIEW_H)
  ctx.globalAlpha = 1
  ctx.fillStyle = INK
  for (let y = 0; y < VIEW_H; y += 12) {
    const jag = ((Math.floor(y / 12) + Math.floor(t * 12)) % 2) * 5
    ctx.fillRect(Math.round(sx) - 3 - jag, y, 3 + jag, 12)
  }
  ctx.restore()
}

function drawChecker(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, size: number) {
  for (let yy = 0; yy < h; yy += size) {
    for (let xx = 0; xx < w; xx += size) {
      ctx.fillStyle = ((xx + yy) / size) % 2 === 0 ? '#ffffff' : INK
      ctx.fillRect(x + xx, y + yy, Math.min(size, w - xx), Math.min(size, h - yy))
    }
  }
}

export type DrawOptions = {
  t: number
  lights?: number
  showCheckpoints?: boolean
  quality?: 'low' | 'medium' | 'high'
  /** boost pads are drawn (off in a Classic Gravity Race, where they do nothing) */
  pads?: boolean
}

export function drawLevel(ctx: CanvasRenderingContext2D, level: Level, camX: number, o: DrawOptions) {
  const theme = level.map.theme
  drawBackground(ctx, camX, theme, o.quality ?? 'high')
  const i0 = Math.max(0, Math.floor(camX / CHUNK_W) - 1)
  const i1 = Math.floor((camX + VIEW_W) / CHUNK_W) + 1
  for (let i = i0; i <= i1; i++) {
    const c = level.chunks[i]
    if (!c) continue
    const prev = level.chunks[i - 1]
    const next = level.chunks[i + 1]
    for (const s of c.solids) {
      if (s.x + s.w < camX || s.x > camX + VIEW_W) continue
      const floater = c.floaters.includes(s)
      // floor and ceiling run on into the neighbouring section at the same height
      const joinL = !floater && s.x === c.x && !!prev && prev.solids.some((o) => o.x + o.w === s.x && o.y === s.y && o.h === s.h)
      const joinR = !floater && s.x + s.w === c.x + CHUNK_W && !!next && next.solids.some((o) => o.x === s.x + s.w && o.y === s.y && o.h === s.h)
      drawSolid(ctx, s, camX, theme, floater, joinL, joinR)
    }
    for (const m of c.movers) {
      if (m.x + m.w < camX || m.x > camX + VIEW_W) continue
      const r = { x: m.x, y: moverY(m, o.t), w: m.w, h: m.h }
      // rails
      ctx.fillStyle = theme.platDark
      ctx.fillRect(Math.round(m.x - camX + m.w / 2) - 1, CEIL_Y, 2, FLOOR_Y - CEIL_Y)
      drawSolid(ctx, r, camX, theme, true)
    }
    for (const s of c.spikes) {
      if (s.x + s.w < camX || s.x > camX + VIEW_W) continue
      if (s.period) drawPopSpikes(ctx, s, Math.round(s.x - camX), o.t)
      else drawSpikes(ctx, Math.round(s.x - camX), s.y, s.w, s.h, s.dir)
    }
    if (o.pads !== false) for (const p of c.pads) {
      if (p.x + p.w < camX || p.x > camX + VIEW_W) continue
      drawPad(ctx, Math.round(p.x - camX), p.y, p.w, p.g, o.t)
    }
    for (const z of c.zones) {
      if (z.x + z.w < camX || z.x > camX + VIEW_W) continue
      drawZone(ctx, Math.round(z.x - camX), z.w, o.t)
    }
    // only where a checkpoint really is (Insane spaces them every other section)
    if (o.showCheckpoints && (c.kind === 'track' || c.kind === 'safe') && i > 1 && level.checkpoints.includes(c.x + 16)) {
      const fx = Math.round(c.x + 16 - camX)
      ctx.fillStyle = INK
      ctx.fillRect(fx, FLOOR_Y - 26, 2, 26)
      ctx.fillStyle = YELLOW
      ctx.fillRect(fx + 2, FLOOR_Y - 26, 9, 6)
    }
  }
  drawStart(ctx, camX, o)
  if (level.finishX !== null) drawFinish(ctx, level.finishX - camX, o.t)
}

function drawStart(ctx: CanvasRenderingContext2D, camX: number, o: DrawOptions) {
  const x = START_LINE_X - camX
  if (x < -120 || x > VIEW_W + 40) return
  // hazard strip along the start platform
  for (let k = -96; k < 64; k += 8) {
    ctx.fillStyle = ((k + 96) / 8) % 2 === 0 ? YELLOW : INK
    ctx.fillRect(x + k, FLOOR_Y + 6, 8, 4)
    ctx.fillRect(x + k, CEIL_Y - 10, 8, 4)
  }
  drawChecker(ctx, x, CEIL_Y, 8, FLOOR_Y - CEIL_Y, 4)
  // START sign
  ctx.fillStyle = INK
  ctx.fillRect(x - 58, CEIL_Y + 6, 46, 15)
  ctx.fillStyle = YELLOW
  ctx.fillRect(x - 57, CEIL_Y + 7, 44, 13)
  ctx.fillStyle = INK
  ctx.font = 'bold italic 11px "Barlow Condensed", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('START', x - 35, CEIL_Y + 14)
  // starting lights
  if (o.lights !== undefined) {
    const lx = x + 20
    ctx.fillStyle = INK
    ctx.fillRect(lx, CEIL_Y + 2, 40, 13)
    for (let i = 0; i < 3; i++) {
      const on = o.lights > i
      const go = o.lights >= 4
      ctx.fillStyle = go ? '#65C94D' : on ? '#E84B4B' : '#3A414C'
      ctx.fillRect(lx + 4 + i * 12, CEIL_Y + 5, 8, 7)
    }
  }
}

function drawFinish(ctx: CanvasRenderingContext2D, x: number, t: number) {
  if (x < -80 || x > VIEW_W + 80) return
  x = Math.round(x)
  // gate posts
  ctx.fillStyle = INK
  ctx.fillRect(x - 6, CEIL_Y, 6, FLOOR_Y - CEIL_Y)
  ctx.fillRect(x + 12, CEIL_Y, 6, FLOOR_Y - CEIL_Y)
  drawChecker(ctx, x, CEIL_Y, 12, FLOOR_Y - CEIL_Y, 6)
  // banner
  ctx.fillStyle = INK
  ctx.fillRect(x - 40, CEIL_Y + 8, 92, 22)
  ctx.fillStyle = YELLOW
  ctx.fillRect(x - 38, CEIL_Y + 10, 88, 18)
  ctx.fillStyle = INK
  ctx.font = 'bold italic 16px "Barlow Condensed", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('FINISH', x + 6, CEIL_Y + 19)
  // waving flags
  for (const fx of [x - 30, x + 44]) {
    ctx.fillStyle = INK
    ctx.fillRect(fx, FLOOR_Y - 34, 2, 34)
    const wave = Math.round(Math.sin(t * 8 + fx) * 1.5)
    drawChecker(ctx, fx + 2, FLOOR_Y - 34 + wave, 12, 8, 4)
  }
}

// ---------- particles ----------------------------------------------------------------

export type ParticleShape = 'sq' | 'flame' | 'streak' | 'leaf' | 'spark' | 'puff' | 'chevron' | 'heart' | 'drop' | 'ring'

export type Particle = {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  max: number
  color: string
  size: number
  shape?: ParticleShape
  /** constant vertical pull, e.g. flames rise, drops fall */
  ay?: number
  spin?: number
}

const MAX_PARTS = 220

/**
 * Spent particles, kept for reuse so a busy race does not churn the garbage collector.
 * A full list drops the new particle rather than shifting the whole array.
 */
const pool: Particle[] = []

function push(list: Particle[], p: Particle) {
  if (list.length >= MAX_PARTS) return
  const q = pool.pop()
  if (!q) {
    list.push(p)
    return
  }
  q.x = p.x
  q.y = p.y
  q.vx = p.vx
  q.vy = p.vy
  q.life = p.life
  q.max = p.max
  q.color = p.color
  q.size = p.size
  q.shape = p.shape
  q.ay = p.ay
  q.spin = p.spin
  list.push(q)
}

/** Live particles plus pooled ones, for tests and diagnostics. */
export function particleStats(list: Particle[]) {
  return { live: list.length, pooled: pool.length, max: MAX_PARTS }
}

const FX_SHAPE: Record<FxKind, ParticleShape> = {
  fire: 'flame',
  wind: 'streak',
  leaf: 'leaf',
  spark: 'spark',
  mist: 'puff',
  momentum: 'chevron',
  heart: 'heart',
  water: 'drop',
}

const pick = (a: string[]) => a[Math.floor(Math.random() * a.length)]

/**
 * One puff of a runner's element trail, left behind at its back.
 * `g` is the runner's gravity, so trails lift away from whichever surface it runs on.
 */
export function spawnTrail(list: Particle[], fx: FxKind, colors: string[], x: number, y: number, g: 1 | -1) {
  const shape = FX_SHAPE[fx]
  const up = -g
  const base: Particle = { x, y, vx: -30 - Math.random() * 30, vy: up * (6 + Math.random() * 14), life: 0, max: 0.35 + Math.random() * 0.25, color: pick(colors), size: 2, shape }
  if (fx === 'fire') Object.assign(base, { ay: up * 40, size: 3 })
  if (fx === 'wind') Object.assign(base, { vx: -90 - Math.random() * 60, vy: 0, max: 0.22, size: 6 + Math.random() * 6 })
  if (fx === 'leaf') Object.assign(base, { vy: up * 4, ay: g * 18, spin: Math.random() * 6, max: 0.6 })
  if (fx === 'mist') Object.assign(base, { vx: -14 - Math.random() * 10, size: 4 + Math.random() * 2, max: 0.6 })
  if (fx === 'momentum') Object.assign(base, { vx: -70, vy: 0, max: 0.25, size: 4 })
  if (fx === 'heart') Object.assign(base, { vy: up * 18, max: 0.55 })
  if (fx === 'water') Object.assign(base, { vy: up * 22, ay: g * 160, max: 0.45 })
  push(list, base)
}

/** The burst a runner throws off the surface it leaves when it switches gravity. */
export function spawnSwitchBurst(list: Particle[], fx: FxKind, colors: string[], x: number, y: number, g: 1 | -1, count = 9) {
  const shape = FX_SHAPE[fx]
  for (let i = 0; i < count; i++) {
    // fan out away from the new direction of travel: the surface being left
    const a = (Math.PI / 2) * (g === 1 ? 1 : -1) + (Math.random() - 0.5) * Math.PI * 0.9
    const s = 40 + Math.random() * 70
    push(list, {
      x,
      y,
      vx: Math.cos(a) * s - 20,
      vy: -Math.sin(a) * s,
      life: 0,
      max: 0.3 + Math.random() * 0.25,
      color: pick(colors),
      size: shape === 'streak' ? 6 : shape === 'puff' ? 4 : 2,
      shape,
      spin: Math.random() * 6,
    })
  }
}

/** Expanding ring and sparks for a perfect flip. */
export function spawnPerfect(list: Particle[], x: number, y: number, color: string) {
  push(list, { x, y, vx: 0, vy: 0, life: 0, max: 0.3, color: '#FFFFFF', size: 6, shape: 'ring' })
  push(list, { x, y, vx: 0, vy: 0, life: 0, max: 0.24, color, size: 3, shape: 'ring' })
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2
    push(list, { x, y, vx: Math.cos(a) * 110, vy: Math.sin(a) * 110, life: 0, max: 0.25, color: i % 2 ? '#FFC928' : '#FFFFFF', size: 2, shape: 'spark' })
  }
}

export function spawnDust(list: Particle[], x: number, y: number, dir: 1 | -1, count: number, color = '#B8C4D1') {
  for (let i = 0; i < count; i++) {
    push(list, { x, y, vx: -20 - Math.random() * 40, vy: -dir * (10 + Math.random() * 30), life: 0, max: 0.35 + Math.random() * 0.25, color, size: 2 })
  }
}

export function spawnBurst(list: Particle[], x: number, y: number, color: string, count: number) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2
    const s = 40 + Math.random() * 90
    push(list, { x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0, max: 0.4 + Math.random() * 0.3, color, size: 2 })
  }
}

export function updateParticles(list: Particle[], dt: number) {
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i]
    p.life += dt
    if (p.ay) p.vy += p.ay * dt
    p.x += p.vx * dt
    p.y += p.vy * dt
    if (!p.ay) p.vy *= 0.96
    if (p.spin) p.spin += dt * 8
    if (p.life >= p.max) {
      // swap-remove: O(1), and the spent particle goes back to the pool
      const last = list.pop() as Particle
      if (last !== p) list[i] = last
      if (pool.length < MAX_PARTS) pool.push(p)
    }
  }
}

export function drawParticles(ctx: CanvasRenderingContext2D, list: Particle[], camX: number) {
  for (const p of list) {
    const k = p.life / p.max
    const fade = Math.max(0, 1 - k)
    const x = Math.round(p.x - camX)
    const y = Math.round(p.y)
    ctx.globalAlpha = fade
    ctx.fillStyle = p.color
    switch (p.shape) {
      case 'flame': {
        const s = Math.max(1, Math.round(p.size * (1 - k * 0.7)))
        ctx.fillRect(x, y, s, s)
        break
      }
      case 'streak':
        ctx.fillRect(x, y, Math.round(p.size), 1)
        break
      case 'leaf': {
        const flip = Math.sin(p.spin ?? 0) > 0
        ctx.fillRect(x, y, flip ? 3 : 2, flip ? 2 : 3)
        break
      }
      case 'spark':
        ctx.fillRect(x - 1, y, 3, 1)
        ctx.fillRect(x, y - 1, 1, 3)
        break
      case 'puff':
        ctx.globalAlpha = fade * 0.5
        ctx.fillRect(x, y, Math.round(p.size + k * 3), Math.round(p.size + k * 3))
        break
      case 'chevron':
        ctx.fillRect(x, y - 2, 1, 1)
        ctx.fillRect(x + 1, y - 1, 1, 1)
        ctx.fillRect(x + 2, y, 1, 1)
        ctx.fillRect(x + 1, y + 1, 1, 1)
        ctx.fillRect(x, y + 2, 1, 1)
        break
      case 'heart':
        ctx.fillRect(x, y, 2, 1)
        ctx.fillRect(x + 3, y, 2, 1)
        ctx.fillRect(x, y + 1, 5, 1)
        ctx.fillRect(x + 1, y + 2, 3, 1)
        ctx.fillRect(x + 2, y + 3, 1, 1)
        break
      case 'drop':
        ctx.fillRect(x, y, 2, 2)
        ctx.fillRect(x, y - 1, 1, 1)
        break
      case 'ring': {
        const r = 4 + k * 22
        ctx.strokeStyle = p.color
        ctx.lineWidth = Math.max(0.5, p.size * fade * 0.5)
        ctx.beginPath()
        ctx.arc(p.x - camX, p.y, r, 0, Math.PI * 2)
        ctx.stroke()
        break
      }
      default:
        ctx.fillRect(x, y, p.size, p.size)
    }
  }
  ctx.globalAlpha = 1
}

export function drawSpeedLines(ctx: CanvasRenderingContext2D, t: number, strength: number) {
  if (strength <= 0) return
  ctx.fillStyle = '#ffffff'
  for (let i = 0; i < 14; i++) {
    const y = 70 + noise(i, 3) * 220
    const len = 30 + noise(i, 5) * 60
    const x = VIEW_W - ((t * 900 + noise(i, 9) * VIEW_W) % (VIEW_W + len))
    ctx.globalAlpha = 0.18 * strength
    ctx.fillRect(x, y, len, 1)
  }
  ctx.globalAlpha = 1
}

export { RUNNER_W, RUNNER_H }
