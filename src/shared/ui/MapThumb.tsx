import React, { useEffect, useRef } from 'react'

import { CEIL_Y, FLOOR_Y, VIEW_H, VIEW_W } from '../game/constants'
import { getMap } from '../game/data'
import { createRng, hashSeed } from '../game/rng'
import { drawBackground } from '../game/render'
import { getImage, onImagesLoaded } from '../game/sprites'

/** A still of a map: its sky, skyline and a stretch of representative track. */
export function MapThumb({ mapId, className }: { mapId: string; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    const g = c?.getContext('2d')
    if (!c || !g) return
    const map = getMap(mapId)
    const t = map.theme
    getImage(t.bg)
    const paint = () => {
    const rng = createRng(hashSeed('thumb', mapId))
    g.clearRect(0, 0, VIEW_W, VIEW_H)
    drawBackground(g, rng.int(0, 4000), t, 'high')
    const block = (x: number, y: number, w: number, h: number) => {
      g.fillStyle = t.platDark
      g.fillRect(x, y, w, h)
      g.fillStyle = t.plat
      g.fillRect(x + 1, y + 1, w - 2, h - 2)
      g.fillStyle = t.platHi
      g.fillRect(x, y, w, 2)
      g.fillRect(x, y + h - 2, w, 2)
      g.fillStyle = t.seam
      for (let k = 32; k < w; k += 32) g.fillRect(x + k, y + 2, 1, h - 4)
    }
    // floor and ceiling runs with gaps, denser on harder maps
    const gapChance = 0.15 + map.gen.density * 0.35
    for (const side of ['f', 'c'] as const) {
      let x = 0
      while (x < VIEW_W) {
        const run = rng.int(3, 7) * 32
        if (side === 'f') block(x, FLOOR_Y, run, VIEW_H - FLOOR_Y)
        else block(x, 0, run, CEIL_Y)
        x += run
        if (rng.chance(gapChance)) x += rng.int(2, 3) * 32
      }
    }
    if (map.gen.w.island || map.gen.w.mover) block(rng.int(6, 12) * 32, 168, 128, 24)
    // hazard stripe
    for (let k = 0; k < VIEW_W; k += 16) {
      g.fillStyle = (k / 16) % 2 === 0 ? '#FFC928' : '#11151B'
      g.fillRect(k, FLOOR_Y + 8, 16, 4)
    }
    }
    paint()
    return onImagesLoaded(paint)
  }, [mapId])
  return <canvas ref={ref} width={VIEW_W} height={VIEW_H} className={`block aspect-video w-full ${className ?? ''}`} />
}
