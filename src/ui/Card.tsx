import { motion } from 'framer-motion'
import type { ReactNode } from 'react'
import { cn } from './cn'

/** A frosted plate for content. `flat` gives the older open section with a rule above it. */
export function Card({ className, children, interactive, flat }: { className?: string; children: ReactNode; interactive?: boolean; flat?: boolean }) {
  return (
    <motion.section
      whileHover={interactive ? { y: -2 } : undefined}
      transition={{ type: 'spring', stiffness: 400, damping: 30 }}
      className={cn(flat ? 'border-t border-[var(--line-strong)] pt-5' : 'glass rounded-3xl p-5 md:p-6', className)}
    >
      {children}
    </motion.section>
  )
}

export function Pill({ children, tone = 'neutral', className }: { children: ReactNode; tone?: 'neutral' | 'accent' | 'ok' | 'warn' | 'danger'; className?: string }) {
  const tones = {
    neutral: 'bg-[var(--line)] text-ink-2',
    accent: 'bg-accent-soft text-accent',
    ok: 'bg-[color-mix(in_oklab,var(--ok)_16%,transparent)] text-ok',
    warn: 'bg-[color-mix(in_oklab,var(--warn)_18%,transparent)] text-warn',
    danger: 'bg-[color-mix(in_oklab,var(--danger)_16%,transparent)] text-danger',
  }
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[0.76rem] font-medium', tones[tone], className)}>
      {children}
    </span>
  )
}

export function CardHeader({ icon, title, action }: { icon?: ReactNode; title: string; action?: ReactNode }) {
  return (
    <header className="mb-4 flex items-center justify-between gap-3">
      <div className="flex items-center gap-2.5">
        {icon && <span className="grid size-8 place-items-center rounded-[0.65rem] bg-accent-soft text-accent">{icon}</span>}
        <h2 className="text-[1.05rem] font-semibold tracking-[-0.015em]">{title}</h2>
      </div>
      {action}
    </header>
  )
}

/** A calm, honest empty state. Never fake content. Compact ones sit left, in line with the list they stand in for. */
export function EmptyState({ icon, title, body, compact, action }: { icon: ReactNode; title: string; body: string; compact?: boolean; action?: ReactNode }) {
  if (compact)
    return (
      <div className="py-1">
        <p className="text-[0.95rem] font-medium">{title}</p>
        <p className="mt-0.5 max-w-[34ch] text-[0.86rem] leading-relaxed text-ink-3">{body}</p>
        {action && <div className="mt-3">{action}</div>}
      </div>
    )
  return (
    <div className="flex flex-col items-center gap-3 py-8 text-center">
      <span className="text-ink-3">{icon}</span>
      <p className="text-[0.95rem] font-medium">{title}</p>
      <p className="max-w-[26ch] text-[0.85rem] leading-relaxed text-ink-3">{body}</p>
      {action}
    </div>
  )
}
