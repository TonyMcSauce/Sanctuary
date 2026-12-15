import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useOnline } from '@/app/useOnline'
import { Button, Field, Sheet, SheetActions, Spinner } from '@/ui'
import { DownloadIcon, TrashIcon } from '@/ui/icons'
import { formatSize, kindOf } from './model'
import type { FilesStore } from './store'
import type { LibraryFile } from './types'

/** Details and a preview for one file. Rename it, tag it, open it or save a copy. */
export interface AttachedTo {
  label: string
  /** The note's page, or null when there is none to open. */
  href: string | null
}

interface SheetProps {
  file: LibraryFile | null
  store: FilesStore
  waiting: boolean
  onClose: () => void
  onDelete: () => void
  /** Where the file is attached, if anywhere. */
  attachedTo?: AttachedTo | null
  onDetach?: () => void
}

export function FileSheet({ file, store, waiting, onClose, onDelete, attachedTo, onDetach }: SheetProps) {
  return (
    <Sheet open={!!file} onClose={onClose} title="File details">
      {file && <FileForm key={file.id} file={file} store={store} waiting={waiting} onClose={onClose} onDelete={onDelete} attachedTo={attachedTo} onDetach={onDetach} />}
    </Sheet>
  )
}

type Preview =
  | { state: 'idle' }
  | { state: 'loading' }
  | { state: 'ready'; url: string; inline: boolean }
  | { state: 'missing' }

function FileForm({ file, store, waiting, onClose, onDelete, attachedTo, onDetach }: Omit<SheetProps, 'file'> & { file: LibraryFile }) {
  const online = useOnline()
  const [name, setName] = useState(file.name)
  const [tags, setTags] = useState(file.tags.join(', '))
  const [preview, setPreview] = useState<Preview>({ state: 'idle' })
  const kind = kindOf(file.content_type)

  // The blob URL is released when the sheet closes or another file opens, so nothing stays in memory.
  const revoke = useRef<null | (() => void)>(null)
  const load = () => {
    setPreview({ state: 'loading' })
    void store.open(file.id).then((opened) => {
      if (!opened) return setPreview({ state: 'missing' })
      revoke.current?.()
      revoke.current = opened.revoke
      setPreview({ state: 'ready', url: opened.url, inline: opened.inline })
    })
  }
  // Bytes already on this device open straight away. Otherwise nothing is downloaded until the person asks.
  useEffect(() => {
    let cancelled = false
    void store.hasLocal(file.id).then((here) => {
      if (here && !cancelled) load()
    })
    return () => {
      cancelled = true
      revoke.current?.()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.id])

  const save = (e: FormEvent) => {
    e.preventDefault()
    void store.edit(file.id, { name, tags: tags.split(',') })
    onClose()
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      <div role="status" aria-live="polite">
        {preview.state === 'idle' && (
          <div className="glass flex flex-col items-start gap-3 rounded-2xl p-4">
            <p className="text-[0.9rem] text-ink-2">This file is in your account but not on this device yet. Getting it uses about {formatSize(file.size)} of data.</p>
            <Button type="button" variant="glass" icon={<DownloadIcon size={18} />} onClick={load}>
              Get this file
            </Button>
          </div>
        )}
        {preview.state === 'loading' && (
          <div className="glass flex items-center gap-3 rounded-2xl p-4 text-[0.9rem] text-ink-2">
            <Spinner size={18} />
            Getting your file…
          </div>
        )}
        {preview.state === 'missing' && (
          <div className="glass flex flex-col items-start gap-3 rounded-2xl p-4">
            <p className="text-[0.9rem] text-danger">
              {online ? 'Could not get this file just now. It may still be uploading from your other device. Try again in a moment.' : 'This file is not on this device yet, and you are offline. Connect to the internet and try again.'}
            </p>
            <Button type="button" variant="glass" onClick={load}>
              Try again
            </Button>
          </div>
        )}
        {preview.state === 'ready' && (
          <div className="flex flex-col gap-3">
            {preview.inline && kind === 'image' && <img src={preview.url} alt={file.name} className="max-h-72 w-full rounded-2xl bg-[var(--line)] object-contain" />}
            {preview.inline && kind === 'audio' && <audio controls src={preview.url} className="w-full" />}
            {preview.inline && kind === 'video' && <video controls playsInline src={preview.url} className="max-h-72 w-full rounded-2xl bg-[var(--line)]" />}
            <div className="flex flex-wrap gap-2">
              {preview.inline && (kind === 'pdf' || kind === 'image') && (
                <a href={preview.url} target="_blank" rel="noopener noreferrer" className="lg inline-flex h-11 items-center rounded-full px-5 text-[0.95rem] font-medium">
                  Open in a new tab
                </a>
              )}
              <a href={preview.url} download={file.name} className="lg inline-flex h-11 items-center gap-2 rounded-full px-5 text-[0.95rem] font-medium">
                <DownloadIcon size={18} />
                Save a copy
              </a>
            </div>
          </div>
        )}
      </div>

      {attachedTo && (
        <div className="glass flex items-center justify-between gap-3 rounded-2xl p-3">
          <p className="min-w-0 text-[0.9rem] [overflow-wrap:anywhere]">
            Attached to{' '}
            {attachedTo.href ? (
              <Link to={attachedTo.href} onClick={onClose} className="font-medium text-accent hover:underline">
                {attachedTo.label}
              </Link>
            ) : (
              <span className="font-medium">{attachedTo.label}</span>
            )}
          </p>
          {onDetach && (
            <Button type="button" size="sm" variant="ghost" onClick={onDetach}>
              Detach
            </Button>
          )}
        </div>
      )}
      <p className="text-[0.84rem] text-ink-3">
        {formatSize(file.size)} · {file.content_type}
        {waiting && ' · Saved on this device, waiting to upload to your account.'}
      </p>
      <Field label="Name" value={name} maxLength={255} onChange={(e) => setName(e.target.value)} hint="This is how the file appears in your Library." />
      <Field label="Tags" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="receipts, 2026" hint="Separate tags with commas." />
      <SheetActions>
        <Button type="button" variant="danger" icon={<TrashIcon size={18} />} onClick={onDelete}>
          Delete
        </Button>
        <Button type="submit" disabled={!name.trim()} why="A file needs a name">
          Save details
        </Button>
      </SheetActions>
    </form>
  )
}
