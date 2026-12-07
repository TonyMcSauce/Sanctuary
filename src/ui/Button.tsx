import { motion, type HTMLMotionProps } from 'framer-motion'
import type { ReactNode } from 'react'
import { cn } from './cn'
import { Spinner } from './Spinner'

type Variant = 'primary' | 'glass' | 'ghost' | 'danger'
type Size = 'md' | 'lg' | 'sm'

const variants: Record<Variant, string> = {
  primary: 'bg-accent text-accent-fg shadow-[0_8px_24px_-8px_var(--accent)] hover:brightness-110',
  glass: 'glass text-ink hover:bg-surface-strong',
  ghost: 'text-ink-2 hover:text-ink hover:bg-accent-soft',
  danger: 'hairline text-danger hover:bg-[color-mix(in_oklab,var(--danger)_10%,transparent)]',
}
const sizes: Record<Size, string> = {
  sm: 'h-9 px-3.5 text-sm rounded-xl gap-2',
  md: 'h-11 px-5 text-[0.95rem] rounded-2xl gap-2.5',
  lg: 'h-[3.25rem] px-6 text-base rounded-2xl gap-3',
}

interface ButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  variant?: Variant
  size?: Size
  loading?: boolean
  block?: boolean
  icon?: ReactNode
  children?: ReactNode
}

export function Button({ variant = 'primary', size = 'md', loading, block, icon, className, children, disabled, ...rest }: ButtonProps) {
  return (
    <motion.button
      whileTap={disabled || loading ? undefined : { scale: 0.97 }}
      transition={{ type: 'spring', stiffness: 500, damping: 30 }}
      disabled={disabled || loading}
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
      className={cn('grid size-10 place-items-center rounded-full text-ink-2 transition-colors hover:bg-accent-soft hover:text-ink', className)}
      {...rest}
    >
      {children}
    </motion.button>
  )
}
