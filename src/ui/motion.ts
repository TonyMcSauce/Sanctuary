import type { Transition, Variants } from 'framer-motion'

/** One family of springs for the whole app, so every movement feels like the same material. */
export const spring: Transition = { type: 'spring', stiffness: 420, damping: 34, mass: 0.9 }
export const springSoft: Transition = { type: 'spring', stiffness: 260, damping: 30 }
/** For the sliding selection lens: quick to start, settles without a wobble. */
export const springLens: Transition = { type: 'spring', stiffness: 520, damping: 38, mass: 0.8 }

/** One orchestrated entrance, used on Home only. Children rise in a quick sequence. */
export const stagger: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.075, delayChildren: 0.04 } },
}
export const rise: Variants = {
  hidden: { opacity: 0, y: 18 },
  show: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 280, damping: 30 } },
}
