import React from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowLeft } from 'lucide-react'

import { BG, CHARACTERS, RACE_MAPS, getMap } from '../shared/game/data'
import { GAME_VERSION } from '../shared/game/constants'
import { sfx } from '../shared/game/audio'
import { Logo } from '../shared/ui/Logo'
import { RunnerSprite } from '../shared/ui/RunnerSprite'
import { EASE } from '../shared/ui/format'

type Props = Partial<typeof args> & { onBack?: () => void }

/** Who and what made the game: the cast, the maps, the engine and the open-source parts it stands on. */
export default function Credits(props: Props) {
  const { showCast, onBack } = { ...args, ...props }
  const reduce = useReducedMotion()
  return (
    <main className="relative h-screen w-full overflow-hidden bg-bg text-text">
      <img src={BG.menu} alt="" className="absolute inset-0 h-full w-full object-cover opacity-15" />
      <button
        onClick={() => {
          sfx.click()
          onBack?.()
        }}
        aria-label="Back to menu"
        className="absolute top-3 left-3 z-10 flex h-10 w-10 items-center justify-center bg-surface transition-colors duration-150 hover:bg-surface-hi sm:top-5 sm:left-5"
      >
        <ArrowLeft className="h-5 w-5" />
      </button>

      <div className="relative h-full overflow-y-auto">
        <div className="mx-auto flex max-w-3xl flex-col items-center px-6 pt-16 pb-20 text-center short:pt-10">
          <Logo size="md" tagline={false} />
          <p className="font-display mt-4 text-lg font-bold tracking-wide text-muted italic">Flip. Run. Survive. Win.</p>

          {showCast && (
            <section className="mt-12 w-full" aria-label="The runners">
              <Heading>The runners</Heading>
              <ul className="mt-5 grid grid-cols-4 gap-x-2 gap-y-5 sm:grid-cols-8">
                {CHARACTERS.map((c, i) => (
                  <motion.li
                    key={c.id}
                    initial={reduce ? { opacity: 0 } : { opacity: 0, y: 10 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.22, delay: i * 0.04, ease: EASE }}
                    className="flex flex-col items-center"
                  >
                    <RunnerSprite charId={c.id} pose="victory" scale={2.4} />
                    <span className="font-display mt-1 text-sm font-black italic" style={{ color: c.color }}>
                      {c.name}
                    </span>
                    <span className="text-[11px] text-muted">{c.identity}</span>
                  </motion.li>
                ))}
              </ul>
            </section>
          )}

          <Block title="Game design & direction" lines={['The LUTANGAI team']} />
          <Block title="Character art" lines={['Official LUTANGAI chibi runner sheet', 'Eight runners, nine poses each']} />
          <Block title="Maps" lines={[...RACE_MAPS.map((m) => `${m.num} · ${m.name}`), `∞ · ${getMap('endless-run').name}`]} />
          <Block title="Engine" lines={['Custom Canvas 2D engine, 60 Hz fixed step', 'Predictive look-ahead rivals', 'Seeded, validated track generation']} />
          <Block title="Sound" lines={['Synthesised in the browser with Web Audio']} />
          <Block title="Built with" lines={['React · TypeScript · Tailwind CSS', 'Framer Motion · Lucide icons · PeerJS']} />
          <Block title="Type" lines={['Barlow Condensed · Inter · JetBrains Mono']} />
          <Block title="Rival names" lines={['Bolt · Kidlat · Hangin · Tala · Alon', 'Dagat · Ulan · Bituin · Sinag · Agos']} />

          <p className="font-display mt-16 text-2xl font-black uppercase italic text-accent">Thanks for running</p>
          <p className="mt-2 font-mono text-xs text-muted">{GAME_VERSION}</p>
        </div>
      </div>
    </main>
  )
}

export const args = {
  showCast: true,
}

export const argTypes = {
  showCast: { control: 'boolean' },
}

function Heading({ children }: { children: React.ReactNode }) {
  return <h2 className="font-display text-sm font-bold tracking-widest text-accent uppercase">{children}</h2>
}

function Block({ title, lines }: { title: string; lines: string[] }) {
  return (
    <section className="mt-10 w-full">
      <Heading>{title}</Heading>
      <ul className="mt-2 space-y-1">
        {lines.map((l) => (
          <li key={l} className="font-display text-xl font-bold italic sm:text-2xl">
            {l}
          </li>
        ))}
      </ul>
    </section>
  )
}
