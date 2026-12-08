import { motion } from 'framer-motion'
import type { ReactNode } from 'react'
import { Ambient, Wordmark, rise, stagger } from '@/ui'
import { CloudOffIcon, SparkIcon, VaultIcon } from '@/ui/icons'

const PROMISES = [
  { icon: <VaultIcon size={20} />, title: 'Truly private', body: 'A vault encrypted on your device before anything leaves it.' },
  { icon: <CloudOffIcon size={20} />, title: 'Always accessible', body: 'Built to work offline, then quietly sync when you are back.' },
  { icon: <SparkIcon size={20} />, title: 'Beautifully yours', body: 'Everything important, in one calm and considered space.' },
]

export function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="min-h-dvh">
      <Ambient />
      <div className="mx-auto grid min-h-dvh max-w-[76rem] items-center gap-12 px-5 py-[calc(2rem+var(--safe-top))] grid-cols-[minmax(0,1fr)] lg:grid-cols-[1.05fr_0.95fr] lg:px-10">
        <motion.section
          className="hidden lg:block"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        >
          <Wordmark size={44} />
          <h1 className="display mt-14 max-w-[14ch] text-[3.4rem] leading-[1.04]">One personal space for everything important.</h1>
          <p className="mt-5 max-w-[34ch] text-lg leading-relaxed text-ink-2">Write, plan, remember and protect, with nothing standing between you and your own thoughts.</p>
          <motion.ul className="mt-12 flex flex-col gap-5" variants={stagger} initial="hidden" animate="show">
            {PROMISES.map((p) => (
              <motion.li key={p.title} variants={rise} className="flex items-start gap-4">
                <span className="lg grid size-10 shrink-0 place-items-center rounded-2xl text-accent">{p.icon}</span>
                <span>
                  <span className="block font-medium">{p.title}</span>
                  <span className="block text-[0.92rem] text-ink-3">{p.body}</span>
                </span>
              </motion.li>
            ))}
          </motion.ul>
        </motion.section>

        <motion.section
          className="mx-auto w-full max-w-[26.5rem]"
          initial={{ opacity: 0, y: 24, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 220, damping: 26, delay: 0.1 }}
        >
          <div className="mb-7 flex justify-center lg:hidden">
            <Wordmark size={40} />
          </div>
          <div className="glass-strong rounded-[2rem] p-6 sm:p-8">
            <h2 className="display text-[1.85rem] leading-tight">{title}</h2>
            <p className="mt-1.5 text-[0.95rem] text-ink-2">{subtitle}</p>
            <div className="mt-6">{children}</div>
          </div>
          {footer && <div className="mt-5 text-center text-[0.9rem] text-ink-2">{footer}</div>}
        </motion.section>
      </div>
    </div>
  )
}
