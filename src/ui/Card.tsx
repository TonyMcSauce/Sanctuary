import { motion } from 'framer-motion'
import type { ReactNode } from 'react'
import { cn } from './cn'

export function Card({ className, children, interactive }: { className?: string; children: ReactNode; interactive?: boolean }) {
  return (
    <motion.section
      whileHover={interactive ? { y: -2 } : undefined}
      transition={{ type: 'spring', stiffness: 400, damping: 28 }}
      className={cn('glass rounded-[1.75rem] p-5 md:p-6', className)}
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
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[0.72rem] font-semibold tracking-wide', tones[tone], className)}>
      {children}
    </span>
  )
}

export function CardHeader({ icon, title, action }: { icon?: ReactNode; title: string; action?: ReactNode }) {
  return (
    <header className="mb-4 flex items-center justify-between gap-3">
      <div className="flex items-center gap-2.5">
        {icon && <span className="grid size-8 place-items-center rounded-xl bg-accent-soft text-accent">{icon}</span>}
        <h2 className="text-[0.95rem] font-semibold">{title}</h2>
      </div>
      {action}
    </header>
  )
}

/** A calm, honest empty state. Never fake content. */
export function EmptyState({ icon, title, body, compact }: { icon: ReactNode; title: string; body: string; compact?: boolean }) {
  return (
    <div className={cn('flex flex-col items-center text-center', compact ? 'gap-2 py-4' : 'gap-3 py-8')}>
      <span className="breathe grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent">{icon}</span>
      <p className="text-[0.95rem] font-medium">{title}</p>
      <p className="max-w-[26ch] text-[0.85rem] leading-relaxed text-ink-3">{body}</p>
    </div>
  )
}
