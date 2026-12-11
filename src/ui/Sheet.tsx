import { AnimatePresence, motion, useDragControls } from 'framer-motion'
import { useEffect, useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { XIcon } from './icons'
import { IconButton } from './Button'
import { cn } from './cn'

/** Pull far enough (a share of the sheet's height) or flick fast enough, and the sheet closes. */
const CLOSE_SHARE = 0.3
const FLICK_SPEED = 500 // px per second
const FLICK_DISTANCE = 24

/** Bottom sheet on phones (pull the handle or the title down to dismiss), centred dialog on larger screens. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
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

  // While a sheet is open the page behind it must not scroll or rubber band (see .sheet-lock in the stylesheet).
  useEffect(() => {
    if (!open) return
    const root = document.documentElement
    root.dataset.sheetOpen = String(Number(root.dataset.sheetOpen ?? '0') + 1)
    return () => {
      const left = Number(root.dataset.sheetOpen ?? '1') - 1
      if (left <= 0) delete root.dataset.sheetOpen
      else root.dataset.sheetOpen = String(left)
    }
  }, [open])

  /** Start a pull from the handle or the title row, but never from a button or a field. */
  const startPull = (e: ReactPointerEvent) => {
    if ((e.target as HTMLElement).closest('button, a, input, textarea, select, [contenteditable]')) return
    drag.start(e)
  }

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
            ref={panelRef}
            data-sheet
            className="glass-strong relative flex max-h-[calc(100dvh_-_0.75rem_-_var(--safe-top))] w-full max-w-md flex-col overscroll-contain rounded-t-[2rem] p-5 pb-[calc(1.25rem+var(--safe-bottom))] md:max-h-[88dvh] md:rounded-[2rem] md:pb-6"
            initial={{ y: 90, opacity: 0, scale: 0.97 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 70, opacity: 0, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 340, damping: 32 }}
            drag="y"
            dragListener={false}
            dragControls={drag}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.7 }}
            onDragEnd={(_, info) => {
              const height = panelRef.current?.offsetHeight ?? 400
              const flicked = info.velocity.y > FLICK_SPEED && info.offset.y > FLICK_DISTANCE
              if (info.offset.y > height * CLOSE_SHARE || flicked) onClose()
            }}
          >
            {/* The visible bar is small, so the area that catches a finger is much larger. */}
            <div
              data-sheet-handle
              className="relative -mt-2 mb-2 flex h-6 shrink-0 touch-none items-center justify-center after:absolute after:-inset-x-8 after:-inset-y-3 after:content-[''] md:hidden"
              onPointerDown={startPull}
              aria-hidden
            >
              <span className="h-1.5 w-10 rounded-full bg-[var(--line-strong)]" />
            </div>
            <div className="mb-3 flex shrink-0 touch-none items-center justify-between" onPointerDown={startPull}>
              <h2 className="display text-xl">{title}</h2>
              <IconButton ref={closeRef} label="Close" onClick={onClose}>
                <XIcon size={18} />
              </IconButton>
            </div>
            {/* The body scrolls on its own, so a long sheet never pushes its actions off screen. */}
            <div className="sheet-body -mx-1 min-h-0 flex-1 overflow-y-auto overscroll-contain px-1">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}

/** The main buttons of a long sheet. They stay in view at the bottom while the form above scrolls. */
export function SheetActions({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('sheet-actions sticky bottom-0 -mb-1 flex items-center justify-between gap-3 pb-1 pt-6', className)}>{children}</div>
}
