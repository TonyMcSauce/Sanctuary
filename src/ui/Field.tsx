import { useId, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { EyeIcon, EyeOffIcon } from './icons'
import { cn } from './cn'

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string
  hint?: string
  error?: string
  leading?: ReactNode
}

export function Field({ label, hint, error, leading, type = 'text', className, id, ...rest }: FieldProps) {
  const auto = useId()
  const inputId = id ?? auto
  const [reveal, setReveal] = useState(false)
  const isPassword = type === 'password'
  const describedBy = error ? `${inputId}-err` : hint ? `${inputId}-hint` : undefined

  return (
    <div className={className}>
      <label htmlFor={inputId} className="mb-1.5 block text-[0.82rem] font-medium text-ink-2">
        {label}
      </label>
      <div
        className={cn(
          'glass group flex h-12 items-center gap-2.5 rounded-2xl px-4 transition-[border-color,box-shadow] duration-200 focus-within:border-[var(--accent)] focus-within:shadow-[0_0_0_4px_var(--accent-soft)]',
          error && 'border-danger',
        )}
      >
        {leading && <span className="text-ink-3">{leading}</span>}
        <input
          id={inputId}
          type={isPassword && reveal ? 'text' : type}
          aria-invalid={!!error}
          aria-describedby={describedBy}
          className="h-full min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-ink-3"
          {...rest}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setReveal((v) => !v)}
            aria-label={reveal ? 'Hide password' : 'Show password'}
            className="grid size-8 pointer-coarse:size-11 place-items-center rounded-full text-ink-3 hover:text-ink"
          >
            {reveal ? <EyeOffIcon size={18} /> : <EyeIcon size={18} />}
          </button>
        )}
      </div>
      {error ? (
        <p id={`${inputId}-err`} className="mt-1.5 text-[0.82rem] text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={`${inputId}-hint`} className="mt-1.5 text-[0.82rem] text-ink-3">
          {hint}
        </p>
      ) : null}
    </div>
  )
}
