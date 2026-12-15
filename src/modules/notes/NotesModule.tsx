import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Navigate, Route, Routes, useMatch, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Button, EmptyState, IconButton, Sheet, cn } from '@/ui'
import { CheckIcon, ChevronLeftIcon, NotesIcon, PinIcon, PlusIcon } from '@/ui/icons'
import { usePhone } from '@/ui/useMediaQuery'
import { useKeyboardScreen } from './keyboardScreen'
import { TrashToastHost } from './TrashToast'
import { NoteEditor, type SaveState } from './NoteEditor'
import { FilterRail } from './FilterRail'
import { NoteAttachments } from '@/modules/library/files/NoteAttachments'
import { NoteMeta } from './NoteMeta'
import { allTags, displayTitle, filterNotes, preview } from './model'
import { useNotes } from './NotesProvider'
import { type Note, type NotesFilter, type NotesView } from './types'

export function useNotesFilter(): [NotesFilter, string] {
  const [params] = useSearchParams()
  const view = (params.get('view') as NotesView | null) ?? 'all'
  const filter: NotesFilter = {
    view: view === 'favourites' || view === 'trash' ? view : 'all',
    folderId: params.get('folder'),
    tag: params.get('tag'),
    query: params.get('q') ?? '',
  }
  return [filter, params.toString() ? `?${params.toString()}` : '']
}

const dateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })

function NoteRow({ note, active, search }: { note: Note; active: boolean; search: string }) {
  const navigate = useNavigate()
  return (
    <li>
      <button
        onClick={() => navigate(`/notes/${note.id}${search}`)}
        aria-current={active ? 'true' : undefined}
        className={cn('block w-full rounded-2xl px-3.5 py-3 text-left transition-colors', active ? 'row-active' : 'hover:bg-[var(--line)]')}
      >
        <span className="flex items-center gap-2">
          {note.pinned && <PinIcon size={14} className="shrink-0 text-accent" />}
          {note.kind === 'journal' && <span className="shrink-0 rounded-full bg-[var(--line)] px-2 py-0.5 text-[0.68rem] text-ink-2">Journal</span>}
          <span className="min-w-0 flex-1 font-medium [overflow-wrap:anywhere]">{displayTitle(note)}</span>
          <span className="shrink-0 text-[0.75rem] text-ink-3">{dateFormat.format(new Date(note.updated_at))}</span>
        </span>
        {preview(note) && <span className="mt-0.5 line-clamp-2 block text-[0.84rem] text-ink-2">{preview(note)}</span>}
        {note.tags.length > 0 && (
          <span className="mt-1.5 flex flex-wrap gap-1.5">
            {note.tags.slice(0, 4).map((t) => (
              <span key={t} className="rounded-full bg-[var(--line)] px-2 py-0.5 text-[0.7rem] text-ink-2">#{t}</span>
            ))}
          </span>
        )}
      </button>
    </li>
  )
}

function ListPane({ onOpenFilters, className }: { onOpenFilters: () => void; className?: string }) {
  const { notes, allNotes, folders, store, ready, error } = useNotes()
  const [filter, search] = useNotesFilter()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const match = useMatch('/notes/:noteId')
  const activeId = match?.params.noteId
  // Trash is shared: deleted journal entries can be restored from here too.
  const visible = useMemo(() => filterNotes(filter.view === 'trash' ? allNotes : notes, folders, filter), [notes, allNotes, folders, filter])
  const title = filter.view === 'trash' ? 'Trash' : filter.view === 'favourites' ? 'Favourites' : filter.folderId ? folders.find((f) => f.id === filter.folderId)?.name ?? 'Folder' : filter.tag ? `#${filter.tag}` : 'All notes'

  const filtering = !!filter.query || !!filter.folderId || !!filter.tag || filter.view !== 'all'
  const clearAll = () => navigate('/notes', { replace: true })

  const create = async () => {
    const note = await store.createNote({ folder_id: filter.folderId, tags: filter.tag ? [filter.tag] : [], favourite: filter.view === 'favourites' })
    navigate(`/notes/${note.id}${search}`)
  }
  const setQuery = (q: string) => {
    const next = new URLSearchParams(params)
    if (q) next.set('q', q)
    else next.delete('q')
    setParams(next, { replace: true })
  }

  return (
    <section className={cn('flex min-h-0 flex-col', className)} aria-label="Notes list">
      <div className="flex items-center justify-between gap-2 pb-3">
        <div className="min-w-0">
          <h1 className="display text-[1.7rem] leading-tight [overflow-wrap:anywhere]">{title}</h1>
          <p className="text-[0.8rem] text-ink-3">
            {visible.length} {visible.length === 1 ? 'note' : 'notes'}
            {filtering && (
              <>
                {' · '}
                <button onClick={clearAll} className="font-medium text-accent hover:underline pointer-coarse:py-2">Clear all</button>
              </>
            )}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Button size="sm" variant="glass" className="xl:hidden" onClick={onOpenFilters}>Folders</Button>
          {filter.view !== 'trash' && <Button size="sm" icon={<PlusIcon size={16} />} onClick={create}>New</Button>}
        </div>
      </div>
      <input
        type="search"
        value={filter.query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search notes"
        aria-label="Search notes"
        className="field-input mb-3 h-10 w-full rounded-full px-4 text-[0.92rem] outline-none focus:border-[var(--accent-line)]"
      />
      {filter.view === 'trash' && visible.length > 0 && (
        <div className="mb-2 flex items-center justify-between text-[0.82rem] text-ink-2">
          <span>Notes here can be restored.</span>
          <button className="font-medium text-danger" onClick={() => window.confirm('Permanently delete everything in Trash? This cannot be undone.') && void store.emptyTrash()}>Empty Trash</button>
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {error ? (
          <EmptyState icon={<NotesIcon />} title="Your notes could not be opened" body={error} />
        ) : !ready ? (
          <div className="flex flex-col gap-2">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-16 rounded-2xl" />)}</div>
        ) : visible.length === 0 ? (
          <EmptyState
            icon={<NotesIcon />}
            title={filter.query ? 'No matching notes' : filter.view === 'trash' ? 'Trash is empty' : filter.view === 'favourites' ? 'No favourites yet' : 'Nothing here yet'}
            body={filter.query ? 'Try fewer or different words.' : filter.view === 'trash' ? 'Deleted notes wait here until you remove them for good.' : 'Start with a first note. It is saved on this device as you type.'}
            compact
            action={
              filtering ? (
                <Button size="sm" variant="glass" onClick={clearAll}>Clear all</Button>
              ) : (
                <Button size="sm" icon={<PlusIcon size={16} />} onClick={create}>Write a note</Button>
              )
            }
          />
        ) : (
          <ul className="flex flex-col gap-0.5 pb-24">{visible.map((n) => <NoteRow key={n.id} note={n} active={n.id === activeId} search={search} />)}</ul>
        )}
      </div>
    </section>
  )
}

function SaveLabel({ state }: { state: SaveState }) {
  const text = state === 'saving' ? 'Saving…' : state === 'conflict' ? 'Kept as a separate copy' : 'Saved'
  return (
    <span className={cn('block truncate whitespace-nowrap text-[0.78rem]', state === 'conflict' ? 'text-warn' : 'text-ink-3')} role="status" title="Saved on this device">
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={state}
          className="inline-block"
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.14 }}
        >
          {text}
          {state === 'saved' && <span className="hidden sm:inline"> on this device</span>}
        </motion.span>
      </AnimatePresence>
    </span>
  )
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

type ClosePhase = 'idle' | 'saving' | 'saved'

function EditorRoute({ onLeaving }: { onLeaving: (leaving: boolean) => void }) {
  const { noteId = '' } = useParams()
  const { allNotes, folders, store, ready, remoteRev } = useNotes()
  const [, search] = useNotesFilter()
  const navigate = useNavigate()
  const reduce = useReducedMotion()
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const [phase, setPhase] = useState<ClosePhase>('idle')
  const flushRef = useRef<(() => Promise<unknown>) | null>(null)
  const alive = useRef(true)
  const note = allNotes.find((n) => n.id === noteId)
  const back = `/notes${search}`

  useEffect(() => setSaveState('saved'), [noteId])
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  if (!ready) return <div className="skeleton m-6 h-40 rounded-3xl" />
  if (!note)
    return (
      <div className="grid flex-1 place-items-center p-8">
        <EmptyState
          icon={<NotesIcon />}
          title="This note is no longer here"
          body="It may have been deleted on another device, or it belongs to another account. Nothing else was affected."
          action={<Button onClick={() => navigate(back, { replace: true })}>Back to your notes</Button>}
        />
      </div>
    )
  const trashed = !!note.deleted_at

  /** Saves what has been typed, shows it is safe, then slides the note away. Nothing is lost if this is interrupted. */
  const saveAndClose = async () => {
    if (phase !== 'idle') return
    setPhase('saving')
    await flushRef.current?.()
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    setPhase('saved')
    await pause(reduce ? 120 : 420)
    if (!alive.current) return
    onLeaving(true)
    await pause(reduce ? 0 : 240)
    if (alive.current) navigate(back)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-0.5 border-b border-line px-2 py-2 md:gap-1 md:px-5">
        <IconButton label="Save and go back to notes" className="max-md:hidden lg:hidden" onClick={() => (trashed ? navigate(back) : void saveAndClose())}><ChevronLeftIcon /></IconButton>
        <div className="min-w-0 flex-1 px-1"><SaveLabel state={saveState} /></div>
        {!trashed && <NoteAttachments noteId={note.id} />}
        <NoteMeta note={note} folders={folders} store={store} onGone={() => navigate(back)} />
        {!trashed && (
          <Button
            size="sm"
            className="ml-1 shrink-0 max-md:px-3.5"
            aria-label="Save and close"
            loading={phase === 'saving'}
            icon={phase === 'saved' ? <CheckIcon size={17} /> : undefined}
            onClick={() => void saveAndClose()}
            disabled={phase === 'saved'}
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span key={phase} initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }} transition={{ duration: 0.12 }}>
                {phase === 'saved' ? 'Saved' : phase === 'saving' ? 'Saving' : 'Save and close'}
              </motion.span>
            </AnimatePresence>
          </Button>
        )}
      </div>
      {saveState === 'conflict' && (
        <p className="bg-[color-mix(in_oklab,var(--warn)_14%,transparent)] px-5 py-2 text-[0.84rem] text-warn md:hidden" role="status">
          Another device changed this note, so your edit was kept as a separate copy.
        </p>
      )}
      {trashed && (
        <div className="flex items-center justify-between gap-3 bg-[var(--line)] px-5 py-2.5 text-[0.88rem]" role="status">
          <span>This note is in Trash.</span>
          <Button size="sm" variant="glass" onClick={() => void store.restoreNote(note.id)}>Restore</Button>
        </div>
      )}
      <NoteEditor key={`${note.id}:${remoteRev[note.id] ?? 0}`} store={store} note={note} readOnly={trashed} onSaveState={setSaveState} dock flushRef={flushRef} />
    </div>
  )
}

function Layout() {
  const editing = !!useMatch('/notes/:noteId')
  const phone = usePhone()
  const screen = editing && phone
  const [sheet, setSheet] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const { notes } = useNotes()
  const tags = useMemo(() => allTags(notes), [notes])
  useKeyboardScreen(screen)
  useEffect(() => {
    if (!editing) setLeaving(false)
  }, [editing])

  const panel = (
    <motion.div
      className={screen ? 'note-screen' : cn('glass min-w-0 flex-1 flex-col overflow-hidden rounded-3xl', editing ? 'flex' : 'hidden md:flex')}
      initial={screen ? { opacity: 0, y: 28 } : false}
      animate={screen ? (leaving ? { opacity: 0, y: 36 } : { opacity: 1, y: 0 }) : undefined}
      transition={leaving ? { duration: 0.22, ease: 'easeIn' } : { type: 'spring', stiffness: 340, damping: 34 }}
    >
      <Routes>
        <Route index element={<div className="grid flex-1 place-items-center p-8"><EmptyState icon={<NotesIcon />} title="Pick a note or start a new one" body="Everything you write is saved on this device as you type." /></div>} />
        <Route path=":noteId" element={<EditorRoute onLeaving={setLeaving} />} />
        <Route path="*" element={<Navigate to="/notes" replace />} />
      </Routes>
    </motion.div>
  )
  return (
    <div className={cn('flex min-h-[28rem] gap-4 md:h-[calc(100dvh-6rem)]', editing ? 'h-[calc(100dvh-1.5rem)] pt-[var(--safe-top)]' : 'h-[calc(100dvh-5.5rem)]')}>
      <FilterRail tags={tags} className="glass hidden w-60 shrink-0 rounded-3xl p-3 xl:flex" />
      <ListPane
        onOpenFilters={() => setSheet(true)}
        className={cn('glass w-full shrink-0 rounded-3xl p-4 md:w-80', editing ? 'hidden md:flex' : 'flex')}
      />
      {screen ? createPortal(panel, document.body) : panel}
      <TrashToastHost />
      <Sheet open={sheet} onClose={() => setSheet(false)} title="Folders and tags">
        <FilterRail tags={tags} onNavigate={() => setSheet(false)} />
      </Sheet>
    </div>
  )
}

export default function NotesModule() {
  return <Layout />
}
