import { useRef, useState } from 'react'
import { useOnline } from '@/app/useOnline'
import { useFiles } from '@/modules/notes/NotesProvider'
import { Button, IconButton, Sheet, SheetActions, cn } from '@/ui'
import { CloudOffIcon, FileIcon, LibraryIcon, MicIcon, PaperclipIcon, SearchIcon, UploadIcon, XIcon } from '@/ui/icons'
import { FileSheet } from './FileSheet'
import type { FilesStore } from './store'
import type { LibraryFile } from './types'
import { attachable, attachedTo, formatSize, isLive, MAX_FILE_LABEL } from './model'
import { useAddFiles } from './useAddFiles'
import { VoiceRecorder } from './VoiceRecorder'

/** The paperclip in a note's header, and the sheet behind it: add files to the note, attach from the Library, open or detach. */
export function NoteAttachments({ noteId }: { noteId: string }) {
  const { files, waiting, store } = useFiles()
  return <NoteAttachmentsView noteId={noteId} files={files} waiting={waiting} store={store} online={useOnline()} />
}

export interface NoteAttachmentsViewProps {
  noteId: string
  files: LibraryFile[]
  waiting: string[]
  store: FilesStore
  online: boolean
}

export function NoteAttachmentsView({ noteId, files, waiting, store, online }: NoteAttachmentsViewProps) {
  const add = useAddFiles(store, online, noteId)
  const [open, setOpen] = useState(false)
  const [picking, setPicking] = useState(false)
  const [recording, setRecording] = useState(false)
  const [detailId, setDetailId] = useState<string | null>(null)
  const picker = useRef<HTMLInputElement>(null)

  const attached = attachedTo(files, noteId)
  const detail = detailId ? files.find((f) => f.id === detailId && isLive(f)) ?? null : null
  const count = attached.length

  const detach = async (id: string, name: string) => {
    await store.attachTo(id, null)
    add.setNotice({ ok: true, text: `Detached ${name} from this note. It is still in your Library.`, onUndo: () => void store.attachTo(id, noteId) })
  }
  const onPick = (list: FileList | null) => {
    void add.addMany(list ? [...list] : [])
    if (picker.current) picker.current.value = ''
  }
  const close = () => {
    setOpen(false)
    add.setNotice(null)
  }

  return (
    <>
      <IconButton label={count > 0 ? `Attachments, ${count}` : 'Attachments'} onClick={() => setOpen(true)} className="relative">
        <PaperclipIcon size={19} className={count > 0 ? 'text-accent' : 'text-ink-3'} />
        {count > 0 && (
          <span aria-hidden className="absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[0.66rem] font-semibold text-accent-fg">
            {count}
          </span>
        )}
      </IconButton>

      {/* Only one sheet is on screen at a time: opening a file's details or the picker steps this one aside, and it comes back after. */}
      <Sheet open={open && !picking && !detail && !recording} onClose={close} title="Attachments">
        <div className="flex flex-col gap-4">
          <input ref={picker} type="file" multiple hidden onChange={(e) => onPick(e.target.files)} aria-label="Choose files to attach" />
          <p className="text-[0.88rem] text-ink-2">Files attached here stay with this note, and they are kept in your Library too. Up to {MAX_FILE_LABEL} each.</p>
          <div className="flex flex-wrap gap-2">
            <Button icon={<UploadIcon size={18} />} loading={!!add.busy} onClick={() => picker.current?.click()}>
              Add files
            </Button>
            <Button variant="glass" icon={<LibraryIcon size={18} />} onClick={() => setPicking(true)}>
              From your Library
            </Button>
            <Button variant="glass" icon={<MicIcon size={18} />} onClick={() => setRecording(true)}>
              Voice note
            </Button>
          </div>

          <div role="status" aria-live="polite">
            {add.busy && <p className="text-[0.86rem] text-ink-2">{add.busy}</p>}
            {!add.busy && add.notice && (
              <p className="flex flex-wrap items-center gap-x-3 text-[0.86rem] text-ink-2">
                {add.notice.text}
                {add.notice.onUndo && (
                  <button
                    className="font-medium text-accent hover:underline"
                    onClick={() => {
                      add.notice!.onUndo!()
                      add.setNotice(null)
                    }}
                  >
                    Undo
                  </button>
                )}
              </p>
            )}
          </div>
          {add.problems.length > 0 && (
            <ul role="alert" className="flex flex-col gap-1 text-[0.86rem] text-danger">
              {add.problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}

          {attached.length === 0 ? (
            <div className="glass rounded-2xl p-4">
              <p className="font-medium">Nothing attached yet</p>
              <p className="mt-0.5 text-[0.86rem] text-ink-3">Add a receipt, a photo or a document, or pick something you already keep in your Library.</p>
            </div>
          ) : (
            <ul className="flex flex-col">
              {attached.map((f) => (
                <li key={f.id} className="flex items-center gap-2 py-2">
                  <button onClick={() => setDetailId(f.id)} aria-label={`Open ${f.name}`} className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
                    <FileIcon size={20} />
                  </button>
                  <div className="min-w-0 flex-1">
                    <button onClick={() => setDetailId(f.id)} className="block w-full text-left font-medium [overflow-wrap:anywhere] hover:text-accent">
                      {f.name}
                    </button>
                    <p className="text-[0.82rem] text-ink-3">
                      {formatSize(f.size)}
                      {waiting.includes(f.id) && (
                        <span className="ml-2 inline-flex items-center gap-1 text-warn">
                          <CloudOffIcon size={13} />
                          Waiting to upload
                        </span>
                      )}
                    </p>
                  </div>
                  <Button size="sm" variant="ghost" aria-label={`Detach ${f.name} from this note`} onClick={() => void detach(f.id, f.name)}>
                    Detach
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <SheetActions className="justify-end">
            <Button onClick={close}>Done</Button>
          </SheetActions>
        </div>
      </Sheet>
      <VoiceRecorder open={recording} onClose={() => setRecording(false)} onSave={async (file) => void (await add.addMany([file]))} />

      <AttachPicker noteId={noteId} files={files} store={store} open={open && picking} onDone={() => setPicking(false)} />

      <FileSheet
        file={open ? detail : null}
        store={store}
        waiting={!!detail && waiting.includes(detail.id)}
        attachedTo={detail ? { label: 'this note', href: null } : null}
        onDetach={() => detail && void detach(detail.id, detail.name).then(() => setDetailId(null))}
        onClose={() => setDetailId(null)}
        onDelete={() => {
          if (!detail) return
          const { id, name } = detail
          setDetailId(null)
          void store.remove(id).then(() => add.setNotice({ ok: true, text: `Deleted ${name} from your Library.`, onUndo: () => void store.restore(id) }))
        }}
      />
    </>
  )
}

/** Pick files you already keep in the Library and attach them to this note. */
function AttachPicker({ noteId, files, store, open, onDone }: { noteId: string; files: LibraryFile[]; store: FilesStore; open: boolean; onDone: () => void }) {
  const [query, setQuery] = useState('')
  const [just, setJust] = useState<string[]>([])
  const list = attachable(files, noteId, query)
  const total = files.filter((f) => isLive(f) && f.note_id !== noteId).length

  const attach = async (id: string, name: string) => {
    await store.attachTo(id, noteId)
    setJust((j) => [...j, name])
  }

  return (
    <Sheet
      open={open}
      onClose={() => {
        setJust([])
        setQuery('')
        onDone()
      }}
      title="Attach from your Library"
    >
      <div className="flex flex-col gap-3">
        {total > 0 && (
          <label className="field-input flex h-11 items-center gap-2 rounded-full px-4 text-ink-3">
            <SearchIcon size={16} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search your files" aria-label="Search your files" className="h-full min-w-0 flex-1 bg-transparent text-[1rem] text-ink outline-none placeholder:text-ink-3" />
            {query && (
              <button onClick={() => setQuery('')} aria-label="Clear search" className="grid size-8 place-items-center">
                <XIcon size={16} />
              </button>
            )}
          </label>
        )}
        <div role="status" aria-live="polite" className="text-[0.86rem] text-ink-2">
          {just.length > 0 && `Attached ${just.length === 1 ? just[0] : `${just.length} files`} to this note.`}
        </div>
        {total === 0 ? (
          <div className="glass rounded-2xl p-4">
            <p className="font-medium">No other files yet</p>
            <p className="mt-0.5 text-[0.86rem] text-ink-3">Everything in your Library is already on this note, or you have not added any files yet. Use Add files to bring one in.</p>
          </div>
        ) : list.length === 0 ? (
          <div className="glass rounded-2xl p-4">
            <p className="font-medium">No files match</p>
            <p className="mt-0.5 text-[0.86rem] text-ink-3">Try a different word.</p>
            <Button className="mt-3" size="sm" variant="glass" onClick={() => setQuery('')}>
              Clear search
            </Button>
          </div>
        ) : (
          <ul className="flex flex-col">
            {list.map((f) => (
              <li key={f.id} className={cn('flex items-center gap-2 py-2', just.includes(f.name) && 'opacity-60')}>
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
                  <FileIcon size={20} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium [overflow-wrap:anywhere]">{f.name}</p>
                  <p className="text-[0.82rem] text-ink-3">
                    {formatSize(f.size)}
                    {f.note_id && ' · Moves from another note'}
                  </p>
                </div>
                <Button size="sm" variant="glass" aria-label={`Attach ${f.name}`} onClick={() => void attach(f.id, f.name)}>
                  Attach
                </Button>
              </li>
            ))}
          </ul>
        )}
        <SheetActions className="justify-end">
          <Button
            onClick={() => {
              setJust([])
              setQuery('')
              onDone()
            }}
          >
            Done
          </Button>
        </SheetActions>
      </div>
    </Sheet>
  )
}
