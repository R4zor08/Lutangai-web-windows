import React, { useEffect, useRef } from 'react'

import { getCharacter } from '../game/data'
import { drawCharacter, frameFor, getImage, onImagesLoaded, type Pose } from '../game/sprites'
import { ATLAS } from '../assets/characters'

type Props = { charId: string; pose?: Pose; scale?: number; animate?: boolean; className?: string; /** an outfit's filter; leave out for the one worn */ outfit?: string }

/** Internal canvas resolution; the 128px atlas cell maps onto its full width. */
const W = 100
const H = 120

/** One LUTANGAI runner, drawn from the same extracted atlas and frame logic the race uses. */
export function RunnerSprite({ charId, pose = 'idle', scale = 3, animate = true, className, outfit }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    const g = c?.getContext('2d')
    if (!c || !g) return
    const ch = getCharacter(charId)
    getImage(ATLAS[charId] ?? ATLAS.ember)
    let raf = 0
    const start = performance.now()
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const paint = (now: number) => {
      g.clearRect(0, 0, W, H)
      const t = (now - start) / 1000
      drawCharacter(g, charId, W * (70 / 128), H - 3, W, frameFor(pose, t), false, 1, ch.color, outfit)
    }
    const loop = (now: number) => {
      paint(now)
      if (animate && !reduced) raf = requestAnimationFrame(loop)
    }
    loop(start)
    // repaint the still once the atlas arrives
    const off = onImagesLoaded(() => paint(performance.now()))
    return () => {
      cancelAnimationFrame(raf)
      off()
    }
  }, [charId, pose, animate, outfit])
  return (
    <canvas
      ref={ref}
      width={W}
      height={H}
      role="img"
      aria-label={getCharacter(charId).name}
      className={className}
      style={{ width: 20 * scale, height: 24 * scale }}
    />
  )
}
