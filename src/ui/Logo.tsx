import { useId } from 'react'
import { cn } from './cn'

/** The Sanctuary mark: a doorway arch with a small light inside. */
export function LogoMark({ size = 36, className }: { size?: number; className?: string }) {
  // Unique per instance: a gradient defined inside a display:none ancestor (the
  // hidden phone sidebar) would otherwise break every other logo on the page.
  const gradientId = useId()
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" className={className} aria-hidden>
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--ink)' }} />
          <stop offset="1" style={{ stopColor: 'var(--accent)' }} />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="120" fill="var(--bg-elev)" stroke="var(--line-strong)" strokeWidth="6" />
      <rect width="512" height="512" rx="120" fill="var(--accent)" opacity=".14" />
      <path d="M168 380V246a88 88 0 0 1 176 0v134" fill="none" stroke={`url(#${gradientId})`} strokeWidth="26" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="256" cy="312" r="17" fill="var(--accent)" />
      <circle cx="256" cy="312" r="36" fill="var(--accent)" opacity=".2" />
    </svg>
  )
}

export function Wordmark({ className, size = 36 }: { className?: string; size?: number }) {
  return (
    <span className={cn('inline-flex items-center gap-3', className)}>
      <LogoMark size={size} />
      <span className="display text-[1.35rem] leading-none">Sanctuary</span>
    </span>
  )
}
