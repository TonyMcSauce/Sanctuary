import { motion } from 'framer-motion'
import type { ReactNode } from 'react'
import { Card, Pill } from '@/ui'
import { CheckIcon } from '@/ui/icons'

export interface ModulePageProps {
  title: string
  tagline: string
  milestone: number
  icon: ReactNode
  features: string[]
  /** Optional extra card, used for the Vault security explanation. */
  aside?: ReactNode
}

/** Honest placeholder for modules that are not built yet. It never imitates working features. */
export function ModulePage({ title, tagline, milestone, icon, features, aside }: ModulePageProps) {
  return (
    <div>
      <header className="mb-8 md:mb-10">
        <p className="eyebrow">Sanctuary</p>
        <h1 className="display mt-2 text-[2.4rem] leading-tight md:text-[3rem]">{title}</h1>
        <p className="mt-2 max-w-[48ch] text-ink-2">{tagline}</p>
      </header>

      <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
        <Card className="relative overflow-hidden">
          <motion.div
            aria-hidden
            className="pointer-events-none absolute -right-16 -top-16 size-64 rounded-full bg-accent opacity-[0.12] blur-3xl"
            animate={{ scale: [1, 1.12, 1] }}
            transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut' }}
          />
          <div className="relative">
            <span className="grid size-14 place-items-center rounded-2xl bg-accent-soft text-accent">{icon}</span>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <h2 className="display text-2xl">Coming in Milestone {milestone}</h2>
              <Pill tone="accent">Not built yet</Pill>
            </div>
            <p className="mt-2 text-[0.95rem] text-ink-2">
              This space is part of the plan and its foundations are in place, but it is not usable yet. Here is what it will offer.
            </p>
            <ul className="mt-5 grid gap-2.5 sm:grid-cols-2">
              {features.map((f) => (
                <li key={f} className="flex items-start gap-2.5 text-[0.92rem]">
                  <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-accent-soft text-accent">
                    <CheckIcon size={12} />
                  </span>
                  <span className="text-ink-2">{f}</span>
                </li>
              ))}
            </ul>
          </div>
        </Card>
        {aside}
      </div>
    </div>
  )
}
