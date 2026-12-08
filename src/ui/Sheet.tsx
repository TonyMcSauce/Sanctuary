import { AnimatePresence, motion, useDragControls } from 'framer-motion'
import { useEffect, useRef, type ReactNode } from 'react'
import { XIcon } from './icons'
import { IconButton } from './Button'

/** Bottom sheet on phones (drag the handle down to dismiss), centred dialog on larger screens. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const drag = useDragControls()

  // Keep the latest onClose without re-running the effect: callers often pass an inline
  // function, and re-running would pull focus back to the close button while typing.
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCloseRef.current()
    window.addEventListener('keydown', onKey)
    closeRef.current?.focus()
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center" role="dialog" aria-modal="true" aria-label={title}>
          <motion.div
            className="absolute inset-0 bg-[rgb(6_9_18/0.38)] backdrop-blur-[6px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            onClick={onClose}
          />
          <motion.div
            className="glass-strong relative w-full max-w-md rounded-t-[2rem] p-5 pb-[calc(1.25rem+var(--safe-bottom))] md:rounded-[2rem] md:pb-6"
            initial={{ y: 90, opacity: 0, scale: 0.97 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 70, opacity: 0, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 340, damping: 32 }}
            drag="y"
            dragListener={false}
            dragControls={drag}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.05, bottom: 0.7 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 110 || info.velocity.y > 600) onClose()
            }}
          >
            <div
              className="-mt-2 mb-2 flex h-6 touch-none items-center justify-center md:hidden"
              onPointerDown={(e) => drag.start(e)}
              aria-hidden
            >
              <span className="h-1.5 w-10 rounded-full bg-[var(--line-strong)]" />
            </div>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="display text-xl">{title}</h2>
              <IconButton ref={closeRef} label="Close" onClick={onClose}>
                <XIcon size={18} />
              </IconButton>
            </div>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
