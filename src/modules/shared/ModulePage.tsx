import { motion } from 'framer-motion'
import type { ReactNode } from 'react'
import { Card, Pill, rise, stagger } from '@/ui'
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
        <h1 className="display mt-2 text-[2.4rem] leading-tight md:text-[3.2rem]">{title}</h1>
        <p className="mt-2 max-w-[48ch] text-ink-2">{tagline}</p>
      </header>

      <div className={aside ? 'grid items-start gap-6 lg:grid-cols-[1.3fr_1fr]' : 'max-w-[52rem]'}>
        <Card className="relative">
          <div className="relative">
            <div className="flex items-center gap-4">
              <span className="glass grid size-14 shrink-0 place-items-center rounded-2xl text-accent">{icon}</span>
              <div className="min-w-0">
                <h2 className="display text-[1.5rem] leading-tight md:text-[1.75rem]">Coming in Milestone {milestone}</h2>
                <div className="mt-1.5">
                  <Pill>Not built yet</Pill>
                </div>
              </div>
            </div>
            <p className="mt-5 max-w-[52ch] text-[0.95rem] text-ink-2">
              This space is part of the plan and its foundations are in place, but it is not usable yet. Here is what it will offer.
            </p>
            <motion.ul variants={stagger} initial="hidden" animate="show" className="mt-6 grid gap-2.5 sm:grid-cols-2">
              {features.map((f) => (
                <motion.li key={f} variants={rise} className="glass flex items-center gap-3 rounded-2xl px-4 py-3 text-[0.92rem]">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[var(--accent-soft)] text-accent">
                    <CheckIcon size={13} />
                  </span>
                  <span className="text-ink-2">{f}</span>
                </motion.li>
              ))}
            </motion.ul>
          </div>
        </Card>
        {aside}
      </div>
    </div>
  )
}
