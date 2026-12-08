import { motion } from 'framer-motion'
import { useId, type ReactNode } from 'react'
import { cn } from './cn'
import { springLens } from './motion'

export interface SegmentItem<T extends string> {
  id: T
  label: ReactNode
  count?: number
}

/** A glass capsule of choices. A lens slides to the chosen one, as in the navigation. */
export function Segmented<T extends string>({
  items, value, onChange, label, kind = 'tabs', className,
}: { items: SegmentItem<T>[]; value: T | null; onChange: (id: T) => void; label: string; kind?: 'tabs' | 'radio'; className?: string }) {
  const lens = useId()
  return (
    <div role={kind === 'tabs' ? 'tablist' : 'radiogroup'} aria-label={label} className={cn('lg no-scrollbar inline-flex max-w-full gap-0.5 overflow-x-auto rounded-full p-1', className)}>
      {items.map((item) => {
        const active = item.id === value
        return (
          <button
            key={item.id}
            role={kind === 'tabs' ? 'tab' : 'radio'}
            aria-selected={kind === 'tabs' ? active : undefined}
            aria-checked={kind === 'radio' ? active : undefined}
            onClick={() => onChange(item.id)}
            className={cn('relative flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-[0.88rem] sm:gap-2 sm:px-4 font-medium transition-colors duration-200', active ? 'text-ink' : 'text-ink-2 hover:text-ink')}
          >
            {active && <motion.span layoutId={lens} aria-hidden className="lens absolute inset-0" transition={springLens} />}
            <span className="relative">{item.label}</span>
            {item.count !== undefined && item.count > 0 && <span className="relative text-[0.74rem] text-ink-3">{item.count}</span>}
          </button>
        )
      })}
    </div>
  )
}
