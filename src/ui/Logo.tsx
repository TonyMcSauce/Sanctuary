import { cn } from './cn'

/** The Sanctuary mark: a doorway arch with a small light inside. Flat, no gradients. */
export function LogoMark({ size = 36, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" className={className} aria-hidden>
      <rect width="512" height="512" rx="112" fill="var(--bg-elev)" stroke="var(--line-strong)" strokeWidth="8" />
      <path d="M168 380V246a88 88 0 0 1 176 0v134" fill="none" stroke="var(--ink)" strokeWidth="26" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="256" cy="316" r="20" fill="var(--accent)" />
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
