import React, { useEffect, useRef } from 'react'
import { Flag } from 'lucide-react'

import type { Hud, LiveTick } from '../../shared/game/RaceView'

/**
 * The compact progress tracker along the bottom of the screen: the start line on the left,
 * the checkered flag on the right, and every runner as a marker in their own colour carrying
 * their place in the race right now. You are the larger gold-ringed marker with YOU over it.
 *
 * Markers move every frame, straight from the game loop and eased toward where each runner
 * really is, so network updates never jitter; a respawn or big correction snaps. Places are
 * read from the same live order as the standings. Runners closer than a marker's width stack
 * upward a step; you always stay on the line. Finishers get a white ring, wipeouts dim, and
 * anyone knocked out is left as a dimmed cross where they went out.
 */
export function RaceProgress({ hud, subscribe }: { hud: Hud; subscribe: (f: (t: LiveTick) => void) => () => void }) {
  const boxRef = useRef<HTMLDivElement>(null)
  const fillRef = useRef<HTMLDivElement>(null)
  const shown = useRef(new Map<string, number>())
  const lastAt = useRef<number | null>(null)

  useEffect(
    () =>
      subscribe((t) => {
        const box = boxRef.current
        if (!box) return
        const now = performance.now()
        const dt = lastAt.current === null ? 1 : Math.min(0.1, (now - lastAt.current) / 1000)
        lastAt.current = now
        const placed: { v: number; el: HTMLElement; me: boolean }[] = []
        t.field.forEach((r, i) => {
          const el = box.querySelector<HTMLElement>(`[data-id="${r.id}"]`)
          if (!el) return
          const target = r.finished ? 1 : r.progress
          const prev = shown.current.get(r.id)
          const v = prev === undefined || Math.abs(target - prev) > 0.08 ? target : prev + (target - prev) * Math.min(1, dt * 14)
          shown.current.set(r.id, v)
          el.dataset.state = r.eliminated ? 'out' : r.finished ? 'fin' : r.dead ? 'dead' : 'run'
          // the place, written only when it changes
          const pos = el.querySelector<HTMLElement>('[data-pos]')
          const label = r.eliminated ? '×' : String(i + 1)
          if (pos && pos.textContent !== label) pos.textContent = label
          placed.push({ v, el, me: el.dataset.me === '1' })
        })
        placed.sort((a, b) => a.v - b.v)
        let lastV = -1
        let lane = 0
        for (const m of placed) {
          lane = m.v - lastV < 0.025 ? Math.min(2, lane + 1) : 0
          lastV = m.v
          const up = m.me ? 0 : lane * 7
          m.el.style.left = `${m.v * 100}%`
          m.el.style.transform = `translate(-50%, calc(-50% - ${up}px))`
          if (m.me && fillRef.current) fillRef.current.style.transform = `scaleX(${m.v})`
        }
      }),
    [subscribe],
  )

  const me = hud.field.find((r) => r.isPlayer)
  const rivals = hud.field.filter((r) => !r.isPlayer)
  const at = (id: string, p: number) => `${(shown.current.get(id) ?? p) * 100}%`

  return (
    <div className="pointer-events-none w-full max-w-xl bg-ink/80 px-3 pt-5 pb-1.5 short:pt-3.5 short:pb-0.5" aria-label="Race progress">
      <div className="relative mx-2 h-5 short:h-4">
        {/* the line, and how far you have come along it */}
        <div className="absolute top-1/2 right-0 left-0 h-1 -translate-y-1/2 bg-surface" />
        {hud.unlocked.sprint && <div className={`absolute top-1/2 right-0 h-1 w-[10%] -translate-y-1/2 ${hud.sprintFinish ? 'bg-accent' : 'bg-accent/40'}`} title="Final sprint" />}
        <div ref={fillRef} className="absolute top-1/2 right-0 left-0 h-1 origin-left -translate-y-1/2 bg-text" style={{ transform: `scaleX(${me?.progress ?? 0})` }} />
        {/* start line */}
        <span className="absolute top-0 bottom-0 left-0 w-[3px] -translate-x-1/2 bg-text" title="Start" />
        {/* checkered finish flag */}
        <span className="absolute -top-3 right-0 flex translate-x-1/2 flex-col items-center" title="Finish">
          <Flag className="h-3.5 w-3.5 text-text" strokeWidth={2.5} aria-hidden />
          <span className="checker mt-px h-4 w-3" />
        </span>

        <div ref={boxRef} className="absolute inset-x-0 top-1/2 h-0">
          {rivals.map((r, i) => (
            <span
              key={r.id}
              data-id={r.id}
              title={r.name}
              className="group absolute top-0 flex h-4 w-4 items-center justify-center rounded-full border-2 border-ink data-[state=dead]:opacity-45 data-[state=fin]:border-text data-[state=out]:opacity-50"
              style={{ left: at(r.id, r.progress), transform: 'translate(-50%, -50%)', background: r.color }}
            >
              <span data-pos className="font-mono text-[8px] leading-none font-bold text-ink">
                {i + 2}
              </span>
            </span>
          ))}
          {me && (
            <span
              data-id={me.id}
              data-me="1"
              className="group absolute top-0 z-10 flex flex-col items-center data-[state=dead]:opacity-60"
              style={{ left: at(me.id, me.progress), transform: 'translate(-50%, -50%)' }}
            >
              <span
                className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-ink ring-2 ring-accent group-data-[state=out]:ring-danger"
                style={{ background: me.color }}
              >
                <span data-pos className="font-mono text-[9px] leading-none font-bold text-ink">
                  {hud.position}
                </span>
              </span>
              <span className="font-display absolute bottom-full mb-1 bg-accent px-1 text-[10px] leading-tight font-black italic text-ink group-data-[state=out]:bg-danger">YOU</span>
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
