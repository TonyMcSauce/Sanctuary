import { AnimatePresence } from 'framer-motion'
import { useRef, useState, type DragEvent } from 'react'
import { useOnline } from '@/app/useOnline'
import { useFiles, useSync } from '@/modules/notes/NotesProvider'
import { FILES_NOT_READY_MESSAGE } from '@/services/sync/engine'
import { Button, Card, CardHeader, EmptyState, cn } from '@/ui'
import { FileIcon, SearchIcon, UploadIcon } from '@/ui/icons'
import { tagCounts } from '../bookmarks/model'
import { FileRow } from './FileRow'
import { FileSheet } from './FileSheet'
import { filterFiles, isLive, KIND_LABELS, kindCounts, MAX_FILE_LABEL, type FileKind } from './model'
import type { FilesStore } from './store'
import type { LibraryFile } from './types'

type Notice = { ok: boolean; text: string; undoId?: string }

export interface FilesViewProps {
  files: LibraryFile[]
  waiting: string[]
  ready: boolean
  error: string | null
  store: FilesStore
  online: boolean
  /** The sync engine's current message, so a wait caused by missing file storage can be explained here. */
  cloudMessage: string | null
}

/** Connected to the app's stores. */
export function FilesSection() {
  const { files, waiting, ready, error, store } = useFiles()
  const { message } = useSync()
  return <FilesView files={files} waiting={waiting} ready={ready} error={error} store={store} online={useOnline()} cloudMessage={message} />
}

/** Add files, find them again, open them. Everything is saved on this device first and works offline. */
export function FilesView({ files, waiting, ready, error, store, online, cloudMessage }: FilesViewProps) {
  const [busy, setBusy] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [problems, setProblems] = useState<string[]>([])
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<FileKind | null>(null)
  const [tag, setTag] = useState<string | null>(null)
  const [starredOnly, setStarredOnly] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [fresh, setFresh] = useState<string[]>([])
  const [dragging, setDragging] = useState(false)
  const picker = useRef<HTMLInputElement>(null)

  const live = files.filter(isLive)
  const kinds = kindCounts(files)
  const tags = tagCounts(files)
  // A filter that no longer leads anywhere (its last file was deleted) must not leave the list empty with no way out.
  const activeKind = kind && kinds.some((k) => k.kind === kind) ? kind : null
  const activeTag = tag && tags.some((t) => t.tag === tag) ? tag : null
  const shown = filterFiles(files, { query, kind: activeKind, starredOnly }).filter((f) => !activeTag || f.tags.includes(activeTag))
  const editing = editingId ? files.find((f) => f.id === editingId && isLive(f)) ?? null : null
  const filtering = !!query.trim() || !!activeKind || !!activeTag || starredOnly
  const clearFilters = () => {
    setQuery('')
    setKind(null)
    setTag(null)
    setStarredOnly(false)
  }

  const addMany = async (list: File[]) => {
    if (list.length === 0 || busy) return
    setNotice(null)
    setProblems([])
    const added: { id: string; name: string }[] = []
    const failed: string[] = []
    for (const [i, file] of list.entries()) {
      setBusy(list.length === 1 ? `Saving ${file.name || 'your file'} on this device…` : `Saving file ${i + 1} of ${list.length} on this device…`)
      const res = await store.add(file)
      if (res.status === 'added') added.push({ id: res.file.id, name: res.file.name })
      else failed.push(res.message)
    }
    setBusy(null)
    setProblems(failed)
    if (added.length > 0) {
      clearFilters()
      setFresh(added.map((a) => a.id))
      window.setTimeout(() => setFresh([]), 2400)
      const what = added.length === 1 ? added[0].name : `${added.length} files`
      const plural = added.length > 1
      setNotice({
        ok: true,
        text: `Saved ${what} on this device. ${online ? `${plural ? 'They are' : 'It is'} uploading to your account in the background.` : `You are offline, so ${plural ? 'they' : 'it'} will upload when you are back online.`}`,
      })
    }
  }

  const onPick = (list: FileList | null) => {
    void addMany(list ? [...list] : [])
    if (picker.current) picker.current.value = '' // so choosing the same file again still counts
  }
  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    void addMany([...e.dataTransfer.files])
  }

  const remove = async (id: string) => {
    setEditingId(null)
    await store.remove(id)
    setNotice({ ok: true, text: 'File deleted.', undoId: id })
  }

  const storageOff = cloudMessage === FILES_NOT_READY_MESSAGE

  return (
    <Card>
      <div
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault()
            setDragging(true)
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false)
        }}
        onDrop={onDrop}
        className={cn('-m-2 rounded-3xl p-2 transition-colors', dragging && 'bg-[var(--accent-soft)] outline outline-2 outline-dashed outline-[var(--accent)]')}
      >
        <CardHeader icon={<FileIcon size={18} />} title="Files" />
        <input ref={picker} type="file" multiple hidden onChange={(e) => onPick(e.target.files)} aria-label="Choose files to add" />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button icon={<UploadIcon size={18} />} loading={!!busy} onClick={() => picker.current?.click()}>
            Add files
          </Button>
          <p className="min-w-0 flex-1 text-[0.84rem] leading-snug text-ink-3">{dragging ? 'Drop to add them.' : `Up to ${MAX_FILE_LABEL} each. Saved on this device first, then uploaded to your account.`}</p>
        </div>

        <div role="status" aria-live="polite">
          {busy && <p className="mt-3 text-[0.86rem] text-ink-2">{busy}</p>}
          {!busy && notice && (
            <p className={cn('mt-3 flex flex-wrap items-center gap-x-3 text-[0.86rem]', notice.ok ? 'text-ink-2' : 'text-danger')}>
              {notice.text}
              {notice.undoId && (
                <button
                  className="font-medium text-accent hover:underline"
                  onClick={async () => {
                    await store.restore(notice.undoId!)
                    setFresh([notice.undoId!])
                    window.setTimeout(() => setFresh([]), 2400)
                    setNotice(null)
                  }}
                >
                  Undo
                </button>
              )}
            </p>
          )}
        </div>
        {problems.length > 0 && (
          <ul role="alert" className="mt-3 flex flex-col gap-1 text-[0.86rem] text-danger">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}
        {storageOff && waiting.length > 0 && <p className="mt-3 text-[0.84rem] text-ink-3">{cloudMessage}</p>}
        {error && <p role="alert" className="mt-3 text-[0.88rem] text-danger">{error}</p>}

        {live.length > 0 && (
          <div className="mt-5 flex flex-col gap-3 border-t border-[var(--line)] pt-4">
            <div className="flex items-center gap-2">
              <label className="field-input flex h-10 min-w-0 flex-1 items-center gap-2 rounded-full px-4 text-ink-3">
                <SearchIcon size={16} />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search files" aria-label="Search files" className="h-full min-w-0 flex-1 bg-transparent text-[1rem] text-ink outline-none placeholder:text-ink-3" />
              </label>
              <button
                onClick={() => setStarredOnly((v) => !v)}
                aria-pressed={starredOnly}
                className={cn('h-10 shrink-0 rounded-full px-4 text-[0.86rem] font-medium transition-colors', starredOnly ? 'bg-accent text-accent-fg' : 'bg-[var(--line)] text-ink-2 hover:text-ink')}
              >
                Starred
              </button>
            </div>
            {(kinds.length > 1 || tags.length > 0) && (
              <ul className="flex flex-wrap items-center gap-1.5" aria-label="Filter files">
                {kinds.length > 1 &&
                  kinds.map((k) => (
                    <li key={k.kind}>
                      <button
                        onClick={() => setKind(activeKind === k.kind ? null : k.kind)}
                        aria-pressed={activeKind === k.kind}
                        className={cn('rounded-full px-3 py-1 text-[0.8rem] font-medium transition-colors', activeKind === k.kind ? 'bg-accent text-accent-fg' : 'bg-[var(--line)] text-ink-2 hover:text-ink')}
                      >
                        {KIND_LABELS[k.kind]} <span className="opacity-70">{k.count}</span>
                      </button>
                    </li>
                  ))}
                {tags.map((t) => (
                  <li key={t.tag}>
                    <button
                      onClick={() => setTag(activeTag === t.tag ? null : t.tag)}
                      aria-pressed={activeTag === t.tag}
                      className={cn('rounded-full px-3 py-1 text-[0.8rem] font-medium transition-colors', activeTag === t.tag ? 'bg-accent text-accent-fg' : 'bg-[var(--line)] text-ink-2 hover:text-ink')}
                    >
                      #{t.tag} <span className="opacity-70">{t.count}</span>
                    </button>
                  </li>
                ))}
                {filtering && (
                  <li>
                    <button onClick={clearFilters} className="px-2 py-1 text-[0.82rem] font-medium text-accent hover:underline">
                      Clear all
                    </button>
                  </li>
                )}
              </ul>
            )}
          </div>
        )}

        <div className="mt-3">
          {!ready ? (
            <div className="skeleton h-16 rounded-2xl" />
          ) : live.length === 0 ? (
            <div>
              <EmptyState compact icon={<FileIcon />} title="No files yet" body="Add a PDF, a photo or a document and it is kept here, ready to open even without a connection." />
              <Button className="mt-3" variant="glass" icon={<UploadIcon size={18} />} onClick={() => picker.current?.click()}>
                Add your first file
              </Button>
            </div>
          ) : shown.length === 0 ? (
            <div>
              <EmptyState compact icon={<SearchIcon />} title="No files match" body={filtering ? 'Try a different word, or clear the filters.' : 'Nothing to show.'} />
              {filtering && (
                <Button className="mt-3" variant="glass" onClick={clearFilters}>
                  Clear all filters
                </Button>
              )}
            </div>
          ) : (
            <ul>
              <AnimatePresence initial={false}>
                {shown.map((f) => (
                  <FileRow key={f.id} file={f} fresh={fresh.includes(f.id)} waiting={waiting.includes(f.id)} activeTag={activeTag} onStar={() => void store.setStarred(f.id, !f.starred)} onOpen={() => setEditingId(f.id)} onTag={(t) => setTag(activeTag === t ? null : t)} />
                ))}
              </AnimatePresence>
            </ul>
          )}
        </div>
      </div>

      <FileSheet file={editing} store={store} waiting={!!editing && waiting.includes(editing.id)} onClose={() => setEditingId(null)} onDelete={() => editing && void remove(editing.id)} />
    </Card>
  )
}
