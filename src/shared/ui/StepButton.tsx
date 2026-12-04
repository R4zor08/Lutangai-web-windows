import React from 'react'

import { sfx } from '../game/audio'

/** The square − / + button beside a number setting (bots, laps), with its click sound. */
export function StepButton({ children, onClick, disabled, label }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; label: string }) {
  return (
    <button
      aria-label={label}
      disabled={disabled}
      onClick={() => {
        sfx.click()
        onClick()
      }}
      className="flex h-9 w-9 items-center justify-center bg-surface text-text transition-colors duration-150 hover:bg-surface-hi disabled:opacity-30"
    >
      {children}
    </button>
  )
}
