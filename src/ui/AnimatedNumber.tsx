import { animate, useReducedMotion } from 'framer-motion'
import { useEffect, useRef } from 'react'

/** Counts up to its value on first show, then eases to any later change. Writes to the DOM directly, so it never re-renders. */
export function AnimatedNumber({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const shown = useRef(0)
  const reduce = useReducedMotion()
  useEffect(() => {
    const node = ref.current
    if (!node) return
    if (reduce) {
      node.textContent = String(value)
      shown.current = value
      return
    }
    const run = animate(shown.current, value, {
      duration: 0.9,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => {
        shown.current = v
        node.textContent = String(Math.round(v))
      },
    })
    return () => run.stop()
  }, [value, reduce])
  return (
    <span ref={ref} className="tabular-nums">
      {reduce ? value : 0}
    </span>
  )
}
