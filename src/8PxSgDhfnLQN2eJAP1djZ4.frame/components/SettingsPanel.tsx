import React, { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { RotateCcw, Volume2, VolumeX, X } from 'lucide-react'

import { sfx } from '../../shared/game/audio'
import type { Quality } from '../../shared/game/RaceView'
import { ACTION_LABEL, BUILT_IN, keyName, setSettings, useSettings, type Action } from '../../shared/game/settings'
import { EASE } from '../../shared/ui/format'


type Props = {
  sound: boolean
  quality: Quality
  onSound?: (on: boolean) => void
  onQuality?: (q: Quality) => void
  onClose: () => void
}

/** Everything you can tune, in a side panel: sound, graphics, controls, accessibility. */
export function SettingsPanel({ sound, quality, onSound, onQuality, onClose }: Props) {
  const s = useSettings()
  const [listening, setListening] = useState<Action | null>(null)

  // rebinding: the next key pressed becomes the action's key; Escape cancels
  useEffect(() => {
    if (!listening) return
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault()
      // the menu also listens for keys; this press belongs to the binding alone
      e.stopImmediatePropagation()
      if (e.code !== 'Escape') {
        const keys = { ...s.keys }
        // a key belongs to one action at a time
        for (const a of Object.keys(keys) as Action[]) if (keys[a] === e.code) keys[a] = null
        keys[listening] = e.code
        setSettings({ keys })
        sfx.click()
      }
      setListening(null)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [listening, s.keys])

  return (
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2, ease: EASE }}
        className="absolute inset-0 z-20 bg-ink/60"
        onClick={onClose}
      />
      <motion.aside
        initial={{ opacity: 0, x: -32 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: -32 }}
        transition={{ duration: 0.22, ease: EASE }}
        role="dialog"
        aria-label="Settings"
        className="absolute inset-y-0 left-0 z-30 flex w-full max-w-md flex-col overflow-y-auto bg-bg2 p-6 sm:p-8 short:p-5"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-extrabold uppercase italic">Settings</h2>
          <button onClick={onClose} aria-label="Close settings" className="flex h-11 w-11 items-center justify-center text-muted transition-colors duration-150 hover:bg-surface hover:text-text">
            <X className="h-5 w-5" />
          </button>
        </div>

        <Section title="Sound">
          <button
            onClick={() => onSound?.(!sound)}
            className="flex h-10 w-full items-center gap-2 bg-bg px-3 text-sm font-semibold transition-colors duration-150 hover:bg-surface"
          >
            {sound ? <Volume2 className="h-4 w-4 text-accent" /> : <VolumeX className="h-4 w-4 text-muted" />}
            {sound ? 'Sound on' : 'Sound off'}
          </button>
          <Slider label="Music" value={s.music} disabled={!sound} onChange={(v) => setSettings({ music: v })} />
          <Slider label="Effects" value={s.sfx} disabled={!sound} onChange={(v) => setSettings({ sfx: v })} onCommit={() => sfx.switch()} />
        </Section>

        <Section title="Graphics">
          <div className="flex gap-1 bg-bg p-1">
            {(['high', 'medium', 'low'] as Quality[]).map((q) => (
              <button
                key={q}
                onClick={() => onQuality?.(q)}
                className={`h-9 flex-1 text-sm font-semibold capitalize transition-colors duration-150 ${q === quality ? 'bg-accent text-ink' : 'text-muted hover:text-text'}`}
              >
                {q}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted">Low turns off trails and effects. If a race stutters, graphics step down on their own.</p>
        </Section>

        <Section title="Controls">
          <Toggle label="Vibration" hint="Buzz on knock-ups and wipeouts, on phones that support it" on={s.haptics} onChange={(v) => setSettings({ haptics: v })} />
          <Toggle label="Left-handed" hint="Sprint and Skill buttons on the left of the screen" on={s.leftHanded} onChange={(v) => setSettings({ leftHanded: v })} />
          <div className="mt-1">
            <p className="text-sm font-semibold">Keys</p>
            <ul className="mt-2 flex flex-col">
              {(['flip', 'sprint', 'skill'] as Action[]).map((a) => {
                const shown = s.keys[a] ?? BUILT_IN[a][0]
                const boundElsewhere = new Set(Object.values(s.keys).filter((v): v is string => !!v))
                const also = BUILT_IN[a]
                  .filter((k) => !boundElsewhere.has(k) && keyName(k) !== keyName(shown))
                  .map(keyName)
                  .filter((k, i, all) => all.indexOf(k) === i)
                  .slice(0, 3)
                return (
                  <li key={a} className="flex items-center justify-between gap-3 border-b border-surface py-2">
                    <span className="min-w-0">
                      <span className="block text-sm">{ACTION_LABEL[a]}</span>
                      {also.length > 0 && <span className="block truncate text-xs text-muted">Also {also.join(', ')}</span>}
                    </span>
                    <button
                      onClick={() => setListening(listening === a ? null : a)}
                      aria-label={`Change the ${ACTION_LABEL[a]} key`}
                      className={`h-9 min-w-24 shrink-0 px-3 font-mono text-sm font-bold transition-colors duration-150 ${listening === a ? 'bg-accent text-ink' : 'bg-bg text-text hover:bg-surface'}`}
                    >
                      {listening === a ? 'Press a key' : keyName(shown)}
                    </button>
                  </li>
                )
              })}
            </ul>
            {Object.values(s.keys).some(Boolean) && (
              <button
                onClick={() => setSettings({ keys: { flip: null, sprint: null, skill: null } })}
                className="mt-2 flex items-center gap-1.5 py-1 text-xs font-semibold text-muted transition-colors duration-150 hover:text-text"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset keys
              </button>
            )}
          </div>
        </Section>

        <Section title="Accessibility">
          <Toggle
            label="Colour assist"
            hint="Pop-up spikes warn with a ! sign and peeking tips, not just a red flash"
            on={s.colourAssist}
            onChange={(v) => setSettings({ colourAssist: v })}
          />
          <p className="text-xs text-muted">Screen shake turns off on its own when your device asks for reduced motion.</p>
        </Section>
      </motion.aside>
    </>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-7 flex flex-col gap-3 short:mt-5">
      <h3 className="font-display text-lg font-bold uppercase italic">{title}</h3>
      {children}
    </section>
  )
}

function Slider({ label, value, disabled, onChange, onCommit }: { label: string; value: number; disabled?: boolean; onChange: (v: number) => void; onCommit?: () => void }) {
  return (
    <label className={`flex items-center gap-3 text-sm ${disabled ? 'opacity-40' : ''}`}>
      <span className="w-16 shrink-0">{label}</span>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={Math.round(value * 100)}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        onPointerUp={onCommit}
        className="h-2 min-w-0 flex-1 accent-[var(--color-accent)]"
      />
      <span className="w-10 shrink-0 text-right font-mono text-xs text-muted tabular-nums">{Math.round(value * 100)}%</span>
    </label>
  )
}

function Toggle({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex items-start justify-between gap-4 text-left">
      <span className="min-w-0">
        <span className="block text-sm font-semibold">{label}</span>
        <span className="block text-xs text-muted">{hint}</span>
      </span>
      <span className={`relative mt-0.5 h-6 w-11 shrink-0 transition-colors duration-150 ${on ? 'bg-accent' : 'bg-surface'}`}>
        <span className={`absolute top-1 left-1 h-4 w-4 bg-ink transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] ${on ? 'translate-x-5' : ''}`} />
      </span>
    </button>
  )
}
