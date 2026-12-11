import { motion } from 'framer-motion'
import { IconButton, cn } from '@/ui'
import { AudioIcon, CloudOffIcon, FileIcon, ImageIcon, PencilIcon, StarIcon, VideoIcon } from '@/ui/icons'
import { formatSize, kindOf, type FileKind } from './model'
import type { LibraryFile } from './types'

const ICONS: Record<FileKind, typeof FileIcon> = { image: ImageIcon, pdf: FileIcon, audio: AudioIcon, video: VideoIcon, other: FileIcon }

const when = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: new Date(iso).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })

export function FileRow({
  file: f,
  fresh,
  waiting,
  onStar,
  onOpen,
  onTag,
  activeTag,
  noteLabel,
}: {
  file: LibraryFile
  /** Just added, so it gets a brief highlight. */
  fresh: boolean
  /** The bytes are on this device but not in the account yet. */
  waiting: boolean
  onStar: () => void
  onOpen: () => void
  onTag: (tag: string) => void
  activeTag: string | null
  /** The note this file is attached to, in words. */
  noteLabel?: string | null
}) {
  const Icon = ICONS[kindOf(f.content_type)]
  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0, paddingTop: 0, paddingBottom: 0 }}
      transition={{ type: 'spring', stiffness: 380, damping: 36 }}
      className={cn('-mx-3 flex items-start gap-3 overflow-hidden rounded-2xl px-3 py-3 transition-colors duration-700', fresh ? 'bg-[var(--accent-soft)]' : 'hover:bg-[color-mix(in_oklab,var(--accent-soft)_55%,transparent)]')}
    >
      <button onClick={onOpen} aria-label={`Open ${f.name}`} className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
        <Icon size={20} />
      </button>
      <div className="min-w-0 flex-1">
        {/* The whole name is shown, because a name is what tells two files apart. */}
        <button onClick={onOpen} className="block w-full text-left font-medium [overflow-wrap:anywhere] hover:text-accent">
          {f.name}
        </button>
        <p className="text-[0.82rem] text-ink-3">
          {formatSize(f.size)} · {when(f.created_at)}
          {waiting && (
            <span className="ml-2 inline-flex items-center gap-1 text-warn">
              <CloudOffIcon size={13} />
              Waiting to upload
            </span>
          )}
        </p>
        {noteLabel && <p className="mt-0.5 text-[0.82rem] text-ink-3 [overflow-wrap:anywhere]">Attached to {noteLabel}</p>}
        {f.tags.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {f.tags.map((t) => (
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
        <IconButton label={f.starred ? 'Remove star' : 'Star'} aria-pressed={f.starred} onClick={onStar} className={f.starred ? 'text-accent' : undefined}>
          <StarIcon size={18} filled={f.starred} />
        </IconButton>
        <IconButton label={`Details for ${f.name}`} onClick={onOpen}>
          <PencilIcon size={18} />
        </IconButton>
      </div>
    </motion.li>
  )
}
