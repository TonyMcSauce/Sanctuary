import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useSyncExternalStore } from 'react'

interface Toast {
  key: number
  title: string
  undo: () => void
}

let current: Toast | null = null
let counter = 0
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

/** Says a note went to Trash and offers Undo. Lives outside any one screen, so it survives leaving the note. */
export function showTrashToast(title: string, undo: () => void) {
  current = { key: ++counter, title, undo }
  emit()
}
const dismiss = () => {
  current = null
  emit()
}

export function TrashToastHost() {
  const toast = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => current,
    () => null,
  )
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(dismiss, 7000)
    return () => clearTimeout(t)
  }, [toast])

  return (
    <div className="pointer-events-none fixed inset-x-3 bottom-[calc(6.25rem+var(--safe-bottom))] z-[60] mx-auto flex max-w-md justify-center md:bottom-6">
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.key}
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className="lg pointer-events-auto flex w-full items-center gap-3 rounded-2xl px-4 py-2.5 text-[0.9rem]"
          >
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">Moved “{toast.title}” to Trash.</span>
            <button
              onClick={() => {
                toast.undo()
                dismiss()
              }}
              className="shrink-0 rounded-full px-3 py-2 font-semibold text-accent hover:underline"
            >
              Undo
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
