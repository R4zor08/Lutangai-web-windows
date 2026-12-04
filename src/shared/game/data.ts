import bgBroken from '../assets/maps/broken.jpg'
import bgCrossing from '../assets/maps/crossing.jpg'
import bgEndless from '../assets/maps/endless.jpg'
import bgFinal from '../assets/maps/final.jpg'
import bgFirstRun from '../assets/maps/first-run.jpg'
import bgMenu from '../assets/maps/menu.jpg'
import bgSplit from '../assets/maps/split.jpg'

export type FxKind = 'fire' | 'wind' | 'leaf' | 'spark' | 'mist' | 'momentum' | 'heart' | 'water'

export type CharacterDef = {
  id: string
  name: string
  color: string
  shade: string
  colorName: string
  /** cosmetic only: trails and switch bursts. Every runner has identical physics. */
  fx: FxKind
  identity: string
  look: string
  fxColors: string[]
}

export const CHARACTERS: CharacterDef[] = [
  { id: 'ember', name: 'EMBER', color: '#E8433F', shade: '#9C2A2A', colorName: 'Red', fx: 'fire', identity: 'Fire', look: 'Flame-red ponytail, aviator goggles, red racing jacket.', fxColors: ['#FF5A2E', '#FFB13B', '#FFE07A'] },
  { id: 'dash', name: 'DASH', color: '#2F7BF0', shade: '#1D4FA8', colorName: 'Blue', fx: 'wind', identity: 'Wind & speed', look: 'Spiky blue hair, white trailing headband, blue track top.', fxColors: ['#8EC5FF', '#FFFFFF', '#3F8CFF'] },
  { id: 'leaf', name: 'LEAF', color: '#4DBA3A', shade: '#2E7A22', colorName: 'Green', fx: 'leaf', identity: 'Nature', look: 'Long green hair with a yellow leaf clip, green hoodie.', fxColors: ['#6FD14F', '#3E9E2E', '#C9F27A'] },
  { id: 'spark', name: 'SPARK', color: '#F5B91C', shade: '#B08108', colorName: 'Yellow', fx: 'spark', identity: 'Electricity', look: 'White cap, star headphones, yellow star jacket.', fxColors: ['#FFE14D', '#FFF6B0', '#F5B91C'] },
  { id: 'mist', name: 'MIST', color: '#9A62EA', shade: '#6640AA', colorName: 'Purple', fx: 'mist', identity: 'Mist', look: 'Violet hood with a cloud badge, long flowing purple hair.', fxColors: ['#C9A8FF', '#E6D8FF', '#9A62EA'] },
  { id: 'rush', name: 'RUSH', color: '#F57A1F', shade: '#B3561A', colorName: 'Orange', fx: 'momentum', identity: 'Momentum', look: 'Brown spiky hair, orange headband, chevron vest.', fxColors: ['#FF9A3C', '#FFD08A', '#F57A1F'] },
  { id: 'pixie', name: 'PIXIE', color: '#F45AAE', shade: '#B0447C', colorName: 'Pink', fx: 'heart', identity: 'Stars & hearts', look: 'Pink twin-tails with a big bow, pink skirt and sneakers.', fxColors: ['#FF7CC4', '#FFC2E3', '#FFFFFF'] },
  { id: 'wave', name: 'WAVE', color: '#22BFD0', shade: '#16818C', colorName: 'Cyan', fx: 'water', identity: 'Water', look: 'Cyan curling wave hair, teal zip top, aqua shoes.', fxColors: ['#5FE0EE', '#C8F7FF', '#22BFD0'] },
]

export function getCharacter(id: string): CharacterDef {
  return CHARACTERS.find((c) => c.id === id) ?? CHARACTERS[0]
}

export type MapStyle = 'concrete' | 'rust' | 'stone' | 'ruins' | 'steel' | 'violet'

export type MapTheme = {
  style: MapStyle
  /** painted backdrop, environment only; collision geometry is drawn over it */
  bg: string
  /** wash over the backdrop to keep platforms readable */
  haze: string
  sky: string
  far: string
  mid: string
  plat: string
  platHi: string
  platDark: string
  seam: string
}

export type GenParams = {
  /** 0..1 how packed features are */
  density: number
  minRun: number
  gapMin: number
  gapMax: number
  w: Partial<Record<FeatureKind, number>>
}

export type FeatureKind =
  | 'floorGap'
  | 'ceilGap'
  | 'floorSpikes'
  | 'ceilSpikes'
  | 'floorStep'
  | 'ceilStep'
  | 'pillar'
  | 'hang'
  | 'island'
  | 'spikedIsland'
  | 'mover'
  | 'narrow'
  /** Insane only: floor and ceiling both spiked, cross it mid-air */
  | 'spikeWall'
  /** Insane only: a band that flips your gravity for you */
  | 'flipZone'
  /** Hard and up: spikes that pop out and retract on a timer, flashing red before they rise */
  | 'popSpikes'

export type MapDef = {
  id: string
  num: string
  name: string
  difficulty: 'Easy' | 'Normal' | 'Hard' | 'Expert' | 'Progressive'
  chunks: number
  speed: number
  endless?: boolean
  theme: MapTheme
  gen: GenParams
  /**
   * How hard the obstacles are at the start and the end of the race (0 gentle, 1.3 brutal).
   * Set by the map's tier, so an Expert map opens harder than an Easy one ever gets.
   */
  ramp: [number, number]
  /** this map's signature obstacle chains, built back to back */
  combos: FeatureKind[][]
  /** chance an obstacle opens one of the chains */
  comboChance: number
  obstacles: string[]
  blurb: string
}

/**
 * Painted parallax backdrops, one per map, generated from the official map showcase.
 * Bundled with the game (shared/assets/maps), so they load offline and never depend on a CDN.
 */
export const BG = {
  firstRun: bgFirstRun,
  crossing: bgCrossing,
  split: bgSplit,
  broken: bgBroken,
  final: bgFinal,
  endless: bgEndless,
  menu: bgMenu,
}

export const MAPS: MapDef[] = [
  {
    id: 'first-run',
    num: '01',
    name: 'FIRST RUN',
    difficulty: 'Easy',
    chunks: 20,
    speed: 150,
    theme: { style: 'concrete', bg: BG.firstRun, haze: 'rgba(214,232,250,0.10)', sky: '#7FB6E8', far: '#6C93BC', mid: '#56789E', plat: '#A3ACB7', platHi: '#DCE2E8', platDark: '#5B6470', seam: '#848E9A' },
    gen: { density: 0.42, minRun: 3, gapMin: 2, gapMax: 3, w: { floorGap: 3, ceilGap: 3, floorSpikes: 1.5, ceilSpikes: 1.2, pillar: 0.9, hang: 0.6 } },
    ramp: [0.25, 0.7],
    combos: [
      ['floorGap', 'ceilGap'],
      ['floorSpikes', 'pillar'],
      ['ceilSpikes', 'floorGap'],
    ],
    comboChance: 0.16,
    obstacles: ['Floor gaps', 'Ceiling gaps', 'Low spikes', 'Pillars'],
    blurb: 'Wide concrete runs and gentle gaps. Learn the rhythm of the switch.',
  },
  {
    id: 'the-crossing',
    num: '02',
    name: 'THE CROSSING',
    difficulty: 'Normal',
    chunks: 25,
    speed: 162,
    theme: { style: 'rust', bg: BG.crossing, haze: 'rgba(255,214,180,0.08)', sky: '#F2B58A', far: '#C98A6A', mid: '#9A6450', plat: '#8E5A3A', platHi: '#CC8D5F', platDark: '#4A2E20', seam: '#6E432C' },
    gen: { density: 0.58, minRun: 3, gapMin: 2, gapMax: 4, w: { floorGap: 3, ceilGap: 3, floorSpikes: 1.5, ceilSpikes: 1.5, pillar: 1.2, hang: 1.2, island: 1.6, spikedIsland: 0.4 } },
    ramp: [0.4, 0.9],
    combos: [
      ['island', 'floorGap'],
      ['pillar', 'hang', 'pillar'],
      ['floorGap', 'ceilGap', 'floorGap'],
      ['island', 'ceilSpikes'],
    ],
    comboChance: 0.22,
    obstacles: ['Floating bridges', 'Vertical barriers', 'Hanging blocks', 'Bridge chains'],
    blurb: 'Rusted bridges over open drops. Alternate floor and ceiling to cross.',
  },
  {
    id: 'split-passage',
    num: '03',
    name: 'SPLIT PASSAGE',
    difficulty: 'Normal',
    chunks: 30,
    speed: 172,
    theme: { style: 'stone', bg: BG.split, haze: 'rgba(190,214,240,0.10)', sky: '#7FA9D9', far: '#5E7FA6', mid: '#4A6488', plat: '#62799A', platHi: '#A6BCD4', platDark: '#33435A', seam: '#4D6280' },
    gen: { density: 0.64, minRun: 3, gapMin: 2, gapMax: 4, w: { floorGap: 2, ceilGap: 2, floorSpikes: 1.2, ceilSpikes: 1.2, floorStep: 1.4, ceilStep: 1.4, island: 2, narrow: 1.6, pillar: 1, hang: 1, spikedIsland: 0.6 } },
    ramp: [0.5, 1.0],
    combos: [
      ['floorStep', 'narrow'],
      ['narrow', 'ceilStep', 'floorGap'],
      ['island', 'island'],
      ['pillar', 'narrow'],
    ],
    comboChance: 0.26,
    obstacles: ['Narrow passages', 'Split levels', 'Suspended platforms', 'Funnel chains'],
    blurb: 'Stacked levels and tight corridors. Frequent switches, more than one way through.',
  },
  {
    id: 'broken-grounds',
    num: '04',
    name: 'BROKEN GROUNDS',
    difficulty: 'Hard',
    chunks: 35,
    speed: 182,
    theme: { style: 'ruins', bg: BG.broken, haze: 'rgba(255,220,190,0.08)', sky: '#E7B9A0', far: '#B98A72', mid: '#8E6A54', plat: '#A07B54', platHi: '#D6B486', platDark: '#56402C', seam: '#7E5F42' },
    gen: { density: 0.74, minRun: 2, gapMin: 3, gapMax: 5, w: { floorGap: 2.5, ceilGap: 2.5, floorSpikes: 1.5, ceilSpikes: 1.5, island: 1.6, spikedIsland: 1.4, mover: 1.8, pillar: 1, hang: 1, floorStep: 0.8, popSpikes: 0.8 } },
    ramp: [0.65, 1.15],
    combos: [
      ['mover', 'spikedIsland'],
      ['floorGap', 'mover', 'ceilGap'],
      ['popSpikes', 'floorGap'],
      ['spikedIsland', 'floorSpikes', 'ceilSpikes'],
    ],
    comboChance: 0.32,
    obstacles: ['Moving platforms', 'Spike rows', 'Large gaps', 'Pop-up spikes'],
    blurb: 'Crumbling ruins with platforms that will not hold still.',
  },
  {
    id: 'final-stretch',
    num: '05',
    name: 'FINAL STRETCH',
    difficulty: 'Expert',
    chunks: 40,
    speed: 196,
    theme: { style: 'steel', bg: BG.final, haze: 'rgba(20,28,44,0.10)', sky: '#18202D', far: '#222C3C', mid: '#2C384B', plat: '#4D5664', platHi: '#8792A2', platDark: '#232831', seam: '#3B424E' },
    gen: { density: 0.86, minRun: 2, gapMin: 3, gapMax: 5, w: { floorGap: 2, ceilGap: 2, floorSpikes: 1.6, ceilSpikes: 1.6, island: 1.4, spikedIsland: 1.8, mover: 1.4, pillar: 1.2, hang: 1.2, narrow: 1.6, floorStep: 0.8, ceilStep: 0.8, popSpikes: 1, spikeWall: 0.6 } },
    ramp: [0.8, 1.3],
    combos: [
      ['narrow', 'spikeWall'],
      ['spikedIsland', 'mover', 'spikedIsland'],
      ['popSpikes', 'narrow', 'popSpikes'],
      ['floorGap', 'ceilGap', 'floorGap', 'ceilGap'],
      ['spikeWall', 'floorGap'],
    ],
    comboChance: 0.4,
    obstacles: ['Rapid switches', 'Narrow openings', 'Spike walls', 'High speed'],
    blurb: 'Dark steel at full pace. Every switch counts down to the checkered gate.',
  },
  {
    id: 'endless-run',
    num: '06',
    name: 'ENDLESS RUN',
    difficulty: 'Progressive',
    chunks: 0,
    speed: 150,
    endless: true,
    theme: { style: 'violet', bg: BG.endless, haze: 'rgba(220,205,255,0.08)', sky: '#9C8FD0', far: '#7C6FB0', mid: '#625893', plat: '#6F6A8C', platHi: '#ADA7CB', platDark: '#3B3754', seam: '#585372' },
    gen: { density: 0.45, minRun: 3, gapMin: 2, gapMax: 4, w: { floorGap: 2, ceilGap: 2, floorSpikes: 1.4, ceilSpikes: 1.4, pillar: 1, hang: 1, island: 1, spikedIsland: 0.8, mover: 0.9, narrow: 0.9, floorStep: 0.6, ceilStep: 0.6, popSpikes: 0.6, spikeWall: 0.3 } },
    // endless climbs from the gentlest start to Expert and beyond; chains unlock as it does
    ramp: [0.15, 1.3],
    combos: [
      ['floorGap', 'ceilGap'],
      ['island', 'mover'],
      ['narrow', 'floorGap'],
      ['popSpikes', 'spikedIsland'],
      ['spikeWall', 'floorGap', 'ceilGap'],
    ],
    comboChance: 0.3,
    obstacles: ['Everything', 'Rising speed', 'No finish'],
    blurb: 'No finish line. The track keeps building and the pace keeps climbing.',
  },
]

export function getMap(id: string): MapDef {
  return MAPS.find((m) => m.id === id) ?? MAPS[0]
}

export const RACE_MAPS = MAPS.filter((m) => !m.endless)

export type Difficulty = 'easy' | 'normal' | 'hard' | 'expert'

export type AIProfile = {
  label: string
  /** seconds between decisions */
  think: number
  /** reaction delay range before a decided switch happens */
  reaction: [number, number]
  /** seconds of look-ahead simulation */
  horizon: number
  depth: number
  samples: number
  /** chance to hesitate on a needed switch */
  miss: number
  /** spontaneous wrong switches per second */
  wrongPerSec: number
  /**
   * chance to look again the moment a planned switch is due, and drop it if the track
   * has changed its mind (a mover swung, a mid-air plan went stale). Accuracy, in effect
   */
  confirm: number
}

export const AI_PROFILES: Record<Difficulty, AIProfile> = {
  // Easy makes plenty of mistakes but should usually still see the flag, not lose all its lives
  easy: { label: 'Easy', think: 0.14, reaction: [0.15, 0.28], horizon: 0.7, depth: 1, samples: 3, miss: 0.14, wrongPerSec: 0.05, confirm: 0.3 },
  normal: { label: 'Normal', think: 0.11, reaction: [0.09, 0.18], horizon: 0.85, depth: 1, samples: 4, miss: 0.08, wrongPerSec: 0.025, confirm: 0.6 },
  hard: { label: 'Hard', think: 0.08, reaction: [0.06, 0.12], horizon: 1.1, depth: 2, samples: 4, miss: 0.03, wrongPerSec: 0.008, confirm: 0.92 },
  // reacting faster than ~0.04s makes a bot commit to a flip before the look-ahead has
  // settled, which measured worse, not better (see tests/sim.test.ts)
  expert: { label: 'Expert', think: 0.05, reaction: [0.04, 0.08], horizon: 1.25, depth: 2, samples: 5, miss: 0.008, wrongPerSec: 0, confirm: 1 },
}

/** How hard the track itself is, separate from how good the rivals are. */
export type TrackLevel = 'easy' | 'normal' | 'hard' | 'insane'

export type TrackTuning = {
  label: string
  hint: string
  density: number
  d: number
  speed: number
  /** chance a long flat run gets a boost pad */
  pads: number
  /** easy: only these obstacles appear */
  only?: FeatureKind[]
  extra?: Partial<Record<FeatureKind, number>>
  /** checkpoints every n sections */
  cpEvery: number
}

export const TRACKS: Record<TrackLevel, TrackTuning> = {
  easy: {
    label: 'Easy',
    hint: 'Gaps, low spikes and pillars, long flat runs, a little slower.',
    density: -0.2,
    d: -0.35,
    speed: 0.94,
    pads: 0.55,
    only: ['floorGap', 'ceilGap', 'floorSpikes', 'ceilSpikes', 'pillar'],
    cpEvery: 1,
  },
  normal: { label: 'Normal', hint: 'The map as designed, with a breather every few obstacles.', density: 0, d: 0, speed: 1, pads: 0.4, cpEvery: 1 },
  hard: {
    label: 'Hard',
    hint: 'Obstacles back to back, pop-up spikes, moving platforms and spiked islands, +7% speed.',
    density: 0.14,
    d: 0.25,
    speed: 1.07,
    pads: 0.3,
    extra: { island: 0.8, spikedIsland: 0.8, mover: 0.8, narrow: 0.6, popSpikes: 0.9 },
    cpEvery: 1,
  },
  insane: {
    label: 'Insane',
    hint: 'Spike walls, flip zones and pop-up spike chains, almost no flat ground, +15% speed, checkpoints every other section.',
    density: 0.28,
    d: 0.5,
    speed: 1.15,
    pads: 0.25,
    extra: { island: 1, spikedIsland: 1.2, mover: 1, narrow: 1, spikeWall: 1.3, flipZone: 1.5, popSpikes: 1.3 },
    cpEvery: 2,
  },
}

/**
 * Obstacle combos: short chains built back to back, picked at random and often mirrored
 * (floor and ceiling swapped), so no two races read the same. Harder tracks unlock more
 * and roll them more often.
 */
export const COMBOS: Record<TrackLevel, { chance: number; sets: FeatureKind[][] }> = {
  easy: { chance: 0.08, sets: [['floorGap', 'ceilGap']] },
  normal: {
    chance: 0.18,
    sets: [
      ['floorGap', 'ceilGap', 'floorGap'],
      ['floorSpikes', 'ceilSpikes'],
      ['pillar', 'hang'],
    ],
  },
  hard: {
    chance: 0.3,
    sets: [
      ['floorGap', 'ceilGap', 'floorGap'],
      ['floorSpikes', 'ceilSpikes', 'floorSpikes'],
      ['island', 'mover'],
      ['narrow', 'floorGap'],
      ['popSpikes', 'popSpikes'],
      ['pillar', 'hang', 'pillar'],
    ],
  },
  insane: {
    chance: 0.42,
    sets: [
      ['spikeWall', 'flipZone', 'spikedIsland'],
      ['flipZone', 'popSpikes', 'ceilGap'],
      ['popSpikes', 'spikeWall', 'popSpikes'],
      ['mover', 'spikedIsland', 'mover'],
      ['narrow', 'flipZone', 'floorGap'],
      ['floorGap', 'ceilGap', 'floorGap', 'ceilGap'],
    ],
  },
}

/** Four emotes, used on the start line and after the finish. Slot 0 is each runner's own taunt. */
export const EMOTES: { id: string; label: string; pose: 'victory' | 'ready' | 'idle' | 'hit' }[] = [
  { id: 'taunt', label: 'Taunt', pose: 'ready' },
  { id: 'gg', label: 'GG', pose: 'victory' },
  { id: 'wow', label: 'Whoa!', pose: 'hit' },
  { id: 'again', label: 'Again!', pose: 'idle' },
]
export const TAUNTS: Record<string, string> = {
  ember: 'Too hot!',
  dash: 'Too slow!',
  leaf: 'Grow up!',
  spark: 'Shocking!',
  mist: 'Poof!',
  rush: 'Keep up!',
  pixie: 'Cute try!',
  wave: 'Wipeout!',
}
export function emoteText(charId: string, i: number) {
  return i === 0 ? (TAUNTS[charId] ?? 'Catch me!') : (EMOTES[i]?.label ?? '')
}

export const TOURNAMENT_POINTS = [10, 8, 6, 5, 4, 3, 2, 1]

export const AI_NAMES = ['Bolt', 'Kidlat', 'Hangin', 'Tala', 'Alon', 'Dagat', 'Ulan', 'Bituin', 'Sinag', 'Agos']

export const TIPS = [
  'Time your gravity switches carefully.',
  'Watch the obstacles ahead — the camera always shows the same distance.',
  'The fastest runner is not always the winner.',
  'Every new match brings a different obstacle layout.',
  'You get one switch in mid-air. Save it for a rescue.',
  'Pinned against a wall? Switch gravity to slip past it.',
  'Ceiling spikes mean the floor is safe. Floor spikes mean look up.',
]
