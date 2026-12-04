import React from 'react'

type Props = { size?: 'sm' | 'md' | 'lg'; tagline?: boolean }

/** LUTANG in white, AI in gold, heavy italic with a hard ink shadow and a speed-line underline. */
export function Logo({ size = 'lg', tagline = true }: Props) {
  // a phone on its side has little height: the big logo drops to medium
  const text = size === 'lg' ? 'text-[64px] sm:text-[84px] short:text-5xl' : size === 'md' ? 'text-5xl' : 'text-3xl'
  const mark = size === 'lg' ? 'h-14 w-14 sm:h-[72px] sm:w-[72px] short:h-10 short:w-10' : size === 'md' ? 'h-10 w-10' : 'h-7 w-7'
  return (
    <div className="inline-flex flex-col items-start select-none">
      <div className="flex items-center gap-2 sm:gap-3">
        <RunnerMark className={mark} />
        <span
          className={`font-display ${text} leading-[0.85] font-black italic tracking-tight`}
          style={{ textShadow: '3px 3px 0 #11151B, 5px 5px 0 #0b0e12', WebkitTextStroke: '1.5px #11151B' }}
        >
          <span className="text-text">LUTANG</span>
          <span className="text-accent">AI</span>
        </span>
      </div>
      <div className={`mt-2 flex w-full items-center gap-1.5 ${size === 'lg' ? 'pl-16 sm:pl-[84px] short:mt-1 short:pl-12' : 'pl-12'}`}>
        <span className="h-1.5 flex-1 -skew-x-[30deg] bg-accent" />
        <span className="h-1.5 w-6 -skew-x-[30deg] bg-accent/70" />
        <span className="h-1.5 w-3 -skew-x-[30deg] bg-accent/40" />
      </div>
      {tagline && (
        <p className={`font-display mt-3 font-bold italic tracking-wide text-muted ${size === 'lg' ? 'pl-16 text-xl sm:pl-[84px] short:mt-1 short:pl-12 short:text-base' : 'pl-12 text-base'}`}>
          Flip. Run. Survive. Win.
        </p>
      )}
    </div>
  )
}

/** A runner silhouette inside two curved gravity arrows. */
function RunnerMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden>
      <path d="M8 18 A18 18 0 0 1 38 12" fill="none" stroke="#FFC928" strokeWidth="4" strokeLinecap="square" />
      <path d="M34 6 L42 12 L33 16 Z" fill="#FFC928" />
      <path d="M40 30 A18 18 0 0 1 10 36" fill="none" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="square" />
      <path d="M14 42 L6 36 L15 32 Z" fill="#FFFFFF" />
      {/* runner */}
      <g fill="#FFFFFF" stroke="#11151B" strokeWidth="1.2">
        <rect x="21" y="13" width="7" height="7" />
        <path d="M20 21 h8 l2 7 h-3 l-1 -3 l-2 4 l3 6 h-3 l-3 -5 l-3 5 h-3 l4 -8 z" />
      </g>
    </svg>
  )
}
