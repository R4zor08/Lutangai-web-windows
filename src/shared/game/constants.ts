/** Logical gameplay resolution. Everything in the simulation is in these units. */
export const VIEW_W = 640
export const VIEW_H = 360
export const TILE = 32
export const CHUNK_W = 640
export const COLS = CHUNK_W / TILE

/** Default surfaces: floor top edge and ceiling bottom edge. */
export const FLOOR_Y = 296
export const CEIL_Y = 64

/** Identical for every character, human or AI. */
export const RUNNER_W = 12
export const RUNNER_H = 18
export const GRAVITY = 1500
export const MAX_VY = 460
export const SWITCH_KICK = 80

/** Fixed simulation timestep. */
export const DT = 1 / 60

export const KILL_TOP = -48
export const KILL_BOTTOM = VIEW_H + 48

/** Runners start here; the start line sits just ahead. */
export const START_X = 72
export const START_LINE_X = 128

/** Seconds a racer may stay pinned against a wall before it counts as trapped. */
export const TRAP_TIME = 2.5

export const GAME_VERSION = 'v0.9.2'
