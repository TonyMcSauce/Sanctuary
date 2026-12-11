import { motion } from 'framer-motion'
import { useState } from 'react'
import { hostOf } from '@/services/sync/bookmarkUrl'
import { IconButton, cn } from '@/ui'
import { CheckIcon, CopyIcon, PencilIcon, StarIcon } from '@/ui/icons'
import { displayTitle } from './model'
import type { Bookmark } from './types'

function pathOf(url: string) {
  try {
    const u = new URL(url)
    const p = `${u.pathname}${u.search}`
    return p === '/' ? u.hostname.replace(/^www\./, '') : p
  } catch {
    return url
  }
}

const when = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: new Date(iso).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })

export function BookmarkRow({
  bookmark: b,
  fresh,
  activeTag,
  onStar,
  onEdit,
  onTag,
}: {
  bookmark: Bookmark
  /** Just saved, so it gets a brief highlight. */
  fresh: boolean
  activeTag: string | null
  onStar: () => void
  onEdit: () => void
  onTag: (tag: string) => void
}) {
  const [copied, setCopied] = useState(false)
  // When the title is just the site name, show the path instead of repeating the site.
  const detail = displayTitle(b) === hostOf(b.url) ? pathOf(b.url) : hostOf(b.url)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(b.url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      /* Clipboard access can be refused. The link is still one tap away. */
    }
  }
  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0, paddingTop: 0, paddingBottom: 0 }}
      transition={{ type: 'spring', stiffness: 380, damping: 36 }}
      className={cn('-mx-3 flex items-start gap-2 overflow-hidden rounded-2xl px-3 py-3 transition-colors duration-700', fresh ? 'bg-[var(--accent-soft)]' : 'hover:bg-[color-mix(in_oklab,var(--accent-soft)_55%,transparent)]')}
    >
      <div className="min-w-0 flex-1">
        <a href={b.url} target="_blank" rel="noopener noreferrer" className="block font-medium [overflow-wrap:anywhere] hover:text-accent">
          {displayTitle(b)}
        </a>
        <p className="truncate text-[0.82rem] text-ink-3">
          {detail} · {when(b.created_at)}
        </p>
        {b.note && <p className="mt-1 line-clamp-2 text-[0.88rem] text-ink-2">{b.note}</p>}
        {b.tags.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {b.tags.map((t) => (
              <li key={t}>
                <button
                  onClick={() => onTag(t)}
                  aria-pressed={activeTag === t}
                  className={cn('rounded-full px-2.5 py-0.5 text-[0.76rem] font-medium transition-colors', activeTag === t ? 'bg-accent text-accent-fg' : 'bg-[var(--line)] text-ink-2 hover:text-ink')}
                >
                  #{t}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex shrink-0 items-center">
        <IconButton label={b.starred ? 'Remove star' : 'Star'} aria-pressed={b.starred} onClick={onStar} className={b.starred ? 'text-accent' : undefined}>
          <StarIcon size={18} filled={b.starred} />
        </IconButton>
        <IconButton label={copied ? 'Link copied' : 'Copy link'} onClick={copy}>
          {copied ? <CheckIcon size={18} /> : <CopyIcon size={18} />}
        </IconButton>
        <IconButton label="Edit bookmark" onClick={onEdit}>
          <PencilIcon size={18} />
        </IconButton>
      </div>
    </motion.li>
  )
}
