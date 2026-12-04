import React from 'react'

import { sfx } from '../game/audio'

type Props = {
  children: React.ReactNode
  onClick?: () => void
  variant?: 'primary' | 'secondary' | 'ghost'
  size?: 'lg' | 'md' | 'sm'
  disabled?: boolean
  className?: string
  icon?: React.ReactNode
  type?: 'button' | 'submit'
}

/** Angled arcade button. Presses down a pixel on click. */
export function ArcadeButton({ children, onClick, variant = 'secondary', size = 'md', disabled, className = '', icon, type = 'button' }: Props) {
  const sizes = {
    lg: 'h-14 px-8 text-2xl',
    md: 'h-11 px-6 text-lg',
    sm: 'h-9 px-4 text-base',
  }
  const variants = {
    primary: 'bg-accent text-ink hover:bg-accent-hi',
    secondary: 'bg-surface text-text hover:bg-surface-hi',
    ghost: 'bg-transparent text-muted hover:text-text hover:bg-bg2',
  }
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={() => {
        sfx.click()
        onClick?.()
      }}
      className={`clip-angle font-display inline-flex items-center justify-center gap-2 font-extrabold whitespace-nowrap uppercase italic tracking-wide transition-[transform,background-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:translate-y-px active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${sizes[size]} ${variants[variant]} ${className}`}
    >
      {icon}
      {children}
    </button>
  )
}
