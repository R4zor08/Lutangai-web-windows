/**
 * Character atlases extracted from the official LUTANGAI sprite sheet
 * (chibi_gravity_runners_sprite_sheet.png, 1448×1086, 8 rows × 9 frames).
 *
 * Each atlas is a 1152×128 strip of nine 128×128 transparent frames,
 * cropped per frame from measured alpha bounds (not a uniform grid),
 * scaled by one shared factor (0.76) so every character keeps the same
 * proportions, foot-aligned to y=125 and torso-centred on x=70.
 *
 *   0 stance · 1–6 run cycle · 7 gravity switch · 8 inverted tumble
 */
import emberAtlas from './ember/atlas.webp'
import dashAtlas from './dash/atlas.webp'
import leafAtlas from './leaf/atlas.webp'
import sparkAtlas from './spark/atlas.webp'
import mistAtlas from './mist/atlas.webp'
import rushAtlas from './rush/atlas.webp'
import pixieAtlas from './pixie/atlas.webp'
import waveAtlas from './wave/atlas.webp'

import emberPortrait from './ember/portrait.webp'
import dashPortrait from './dash/portrait.webp'
import leafPortrait from './leaf/portrait.webp'
import sparkPortrait from './spark/portrait.webp'
import mistPortrait from './mist/portrait.webp'
import rushPortrait from './rush/portrait.webp'
import pixiePortrait from './pixie/portrait.webp'
import wavePortrait from './wave/portrait.webp'

export const FRAME = 128
export const PIVOT = { x: 70, y: 125 }
/** Height of the character's body inside a 128 cell, used to size sprites. */
export const BODY_H = 96

export const ATLAS: Record<string, string> = {
  ember: emberAtlas,
  dash: dashAtlas,
  leaf: leafAtlas,
  spark: sparkAtlas,
  mist: mistAtlas,
  rush: rushAtlas,
  pixie: pixieAtlas,
  wave: waveAtlas,
}

export const PORTRAIT: Record<string, string> = {
  ember: emberPortrait,
  dash: dashPortrait,
  leaf: leafPortrait,
  spark: sparkPortrait,
  mist: mistPortrait,
  rush: rushPortrait,
  pixie: pixiePortrait,
  wave: wavePortrait,
}

export type AnimName = 'idle' | 'ready' | 'run' | 'switch' | 'fall' | 'land' | 'hit' | 'eliminate' | 'respawn' | 'victory'

/** Frame order per animation (indices into the atlas strip). Mirrors each character's animations.json. */
export const ANIMS: Record<AnimName, { frames: number[]; fps: number; loop: boolean }> = {
  idle: { frames: [0, 0, 0, 0], fps: 4, loop: true },
  ready: { frames: [0, 4, 0, 4], fps: 4, loop: true },
  run: { frames: [1, 2, 3, 4, 5, 6], fps: 14, loop: true },
  switch: { frames: [7, 7, 8, 8], fps: 12, loop: false },
  fall: { frames: [3], fps: 8, loop: true },
  land: { frames: [4, 1, 1, 1], fps: 16, loop: false },
  hit: { frames: [7, 7, 7, 7], fps: 12, loop: false },
  eliminate: { frames: [8, 8, 8, 8, 8, 8], fps: 12, loop: false },
  respawn: { frames: [0, 0, 0, 0, 0, 0], fps: 12, loop: false },
  victory: { frames: [7, 0, 7, 0, 7, 0], fps: 6, loop: true },
}
