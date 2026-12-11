import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { Button, Sheet } from '@/ui'
import { useAuth } from './AuthProvider'
import { APP_VERSION, releasesToShow, type Release } from './releases'
import { applyUpdateNow, dismissUpdate, useUpdateWaiting } from './updateStore'

const SEEN_KEY = 'sanctuary:seen-version'

function readSeen(): string | null {
  try {
    return localStorage.getItem(SEEN_KEY)
  } catch {
    return null
  }
}
function writeSeen(v: string) {
  try {
    localStorage.setItem(SEEN_KEY, v)
  } catch {
    /* private mode: the sheet may show again, which is harmless */
  }
}

/** The quiet "update ready" card, and the short "What's new" sheet shown once after an update. */
export function UpdateHost() {
  const { user } = useAuth()
  const waiting = useUpdateWaiting()
  const [shown, setShown] = useState<Release[]>([])
  const [applying, setApplying] = useState(false)

  // Only people who are signed in see What's new, so a first visit is never greeted with a changelog.
  useEffect(() => {
    if (!user) return
    const news = releasesToShow(readSeen())
    // Remember the version straight away so a reload never repeats the sheet. The text is already in `shown`.
    writeSeen(APP_VERSION)
    if (news.length) setShown(news)
  }, [user])

  return (
    <>
      <AnimatePresence>
        {waiting && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            className="pointer-events-none fixed inset-x-0 bottom-[calc(6.2rem+var(--safe-bottom))] z-40 flex justify-center px-4 md:bottom-6"
          >
            <div role="status" aria-live="polite" className="glass-strong pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl p-3.5">
              <span className="min-w-0 flex-1 text-[0.9rem] leading-snug">
                <span className="block font-medium">A fresh version is ready</span>
                <span className="block text-ink-3">Your notes are safe. Update when it suits you.</span>
              </span>
              <Button size="sm" variant="ghost" onClick={dismissUpdate}>
                Later
              </Button>
              <Button
                size="sm"
                loading={applying}
                onClick={() => {
                  setApplying(true)
                  void applyUpdateNow()
                }}
              >
                Update now
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <Sheet open={shown.length > 0} onClose={() => setShown([])} title="What's new">
        <div className="flex flex-col gap-4 pb-1">
          {shown.map((r) => (
            <section key={r.v} aria-label={`Version ${r.v}`}>
              <p className="mb-1.5 text-[0.78rem] font-medium text-ink-3">Version {r.v}</p>
              <ul className="flex flex-col gap-2">
                {r.items.map((item) => (
                  <li key={item} className="text-[0.95rem] leading-snug text-ink-2">
                    {item}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <Button block onClick={() => setShown([])}>
            Got it
          </Button>
        </div>
      </Sheet>
    </>
  )
}
