import { motion } from 'framer-motion'
import type { ReactNode } from 'react'
import { spring } from '@/ui'
import { AlertIcon } from '@/ui/icons'

/** The calm result panel used after a reset email, a verified email, or a failed link. */
export function StatusPanel({ tone, title, body, action }: { tone: 'ok' | 'error'; title: string; body: ReactNode; action?: ReactNode }) {
  const ok = tone === 'ok'
  return (
    <div className="flex flex-col items-center gap-3 py-2 text-center" role={ok ? 'status' : 'alert'}>
      <motion.span
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={spring}
        className={`grid size-16 place-items-center rounded-full ${ok ? 'bg-[color-mix(in_oklab,var(--ok)_16%,transparent)] text-ok' : 'bg-[color-mix(in_oklab,var(--danger)_14%,transparent)] text-danger'}`}
      >
        {ok ? (
          <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden>
            <motion.path
              d="M6.5 14.8 11.8 20 21.5 8.5"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.4, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
            />
          </svg>
        ) : (
          <AlertIcon size={28} />
        )}
      </motion.span>
      <p className="display text-[1.3rem]">{title}</p>
      <p className="max-w-[32ch] text-[0.92rem] text-ink-2">{body}</p>
      {action && <div className="mt-3 w-full">{action}</div>}
    </div>
  )
}
