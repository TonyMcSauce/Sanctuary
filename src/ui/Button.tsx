import { motion, type HTMLMotionProps } from 'framer-motion'
import type { ReactNode } from 'react'
import { cn } from './cn'
import { Spinner } from './Spinner'

type Variant = 'primary' | 'glass' | 'ghost' | 'danger'
type Size = 'md' | 'lg' | 'sm'

const variants: Record<Variant, string> = {
  primary: 'btn-accent text-accent-fg hover:brightness-110',
  glass: 'lg text-ink hover:brightness-105',
  ghost: 'text-ink-2 hover:text-ink hover:bg-accent-soft',
  danger: 'hairline text-danger hover:bg-[color-mix(in_oklab,var(--danger)_10%,transparent)]',
}
const sizes: Record<Size, string> = {
  sm: 'h-9 px-4 text-sm rounded-full gap-2 pointer-coarse:h-11',
  md: 'h-11 px-5.5 text-[0.95rem] rounded-full gap-2.5',
  lg: 'h-[3.1rem] px-7 text-base rounded-full gap-3',
}

interface ButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  variant?: Variant
  size?: Size
  loading?: boolean
  /** Said out loud (and as a tooltip) while the button is disabled, so it never just looks broken. */
  why?: string
  block?: boolean
  icon?: ReactNode
  children?: ReactNode
}

export function Button({ variant = 'primary', size = 'md', loading, why, block, icon, className, children, disabled, ...rest }: ButtonProps) {
  return (
    <motion.button
      whileTap={disabled || loading ? undefined : { scale: 0.955 }}
      whileHover={disabled || loading ? undefined : { y: -1 }}
      transition={{ type: 'spring', stiffness: 520, damping: 28 }}
      disabled={disabled || loading}
      title={disabled && why ? why : rest.title}
      className={cn(
        'inline-flex select-none items-center justify-center font-medium transition-[background,filter,color] duration-200 disabled:cursor-not-allowed disabled:opacity-55',
        variants[variant],
        sizes[size],
        block && 'w-full',
        className,
      )}
      {...rest}
    >
      {loading ? <Spinner size={18} /> : icon}
      {children}
      {disabled && why && <span className="sr-only"> ({why})</span>}
    </motion.button>
  )
}

export function IconButton({
  label,
  className,
  children,
  ...rest
}: Omit<HTMLMotionProps<'button'>, 'children'> & { label: string; children: ReactNode }) {
  return (
    <motion.button
      whileTap={{ scale: 0.92 }}
      transition={{ type: 'spring', stiffness: 500, damping: 30 }}
      aria-label={label}
      title={label}
      className={cn('grid size-10 pointer-coarse:size-11 place-items-center rounded-full text-ink-2 transition-colors hover:bg-accent-soft hover:text-ink', className)}
      {...rest}
    >
      {children}
    </motion.button>
  )
}
