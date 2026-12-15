import { useState } from 'react'
import { Button, IconButton, Sheet, cn } from '@/ui'
import { InfoIcon, PinIcon, TrashIcon } from '@/ui/icons'
import { displayTitle, folderPath, liveFolders } from './model'
import { showTrashToast } from './TrashToast'
import type { NotesStore } from './store'
import type { Folder, Note } from './types'

/** Header actions for one note: favourite, pin, and a details sheet for folder, tags and delete. */
export function NoteMeta({ note, folders, store, onGone }: { note: Note; folders: Folder[]; store: NotesStore; onGone: () => void }) {
  const [open, setOpen] = useState(false)
  const [tag, setTag] = useState('')
  const trashed = !!note.deleted_at
  /** Moves the note to Trash right away. Nothing is lost: Undo brings it back, and so does the Trash view. */
  const trash = () => {
    setOpen(false)
    onGone()
    void store.trashNote(note.id)
    showTrashToast(displayTitle(note), () => void store.restoreNote(note.id))
  }
  const path = folderPath(folders, note.folder_id).map((f) => f.name).join(' / ')

  return (
    <div className="flex items-center gap-0.5">
      {!trashed && (
        <>
          <IconButton label={note.favourite ? 'Remove from favourites' : 'Add to favourites'} onClick={() => void store.setFavourite(note.id, !note.favourite)}>
            <span className={cn('text-lg leading-none', note.favourite ? 'text-accent' : 'text-ink-3')} aria-hidden>{note.favourite ? '★' : '☆'}</span>
          </IconButton>
          <IconButton label={note.pinned ? 'Unpin note' : 'Pin note'} className="max-md:hidden" onClick={() => void store.setPinned(note.id, !note.pinned)}>
            <PinIcon size={19} className={note.pinned ? 'text-accent' : 'text-ink-3'} />
          </IconButton>
        </>
      )}
      <IconButton label="Note details" className="md:hidden" onClick={() => setOpen(true)}>
        <InfoIcon size={20} className="text-ink-3" />
      </IconButton>
      <Button size="sm" variant="ghost" className="max-md:hidden" onClick={() => setOpen(true)}>Details</Button>
      {!trashed && (
        <IconButton label="Move to Trash" className="hover:text-danger" onClick={trash}>
          <TrashIcon size={19} className="text-ink-3" />
        </IconButton>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} title="Note details">
        <div className="flex flex-col gap-5">
          {!trashed && (
            <>
              <Button variant="glass" className="md:hidden" icon={<PinIcon size={18} />} onClick={() => void store.setPinned(note.id, !note.pinned)}>
                {note.pinned ? 'Unpin from the top' : 'Pin to the top'}
              </Button>
              <label className="flex flex-col gap-1.5 text-[0.85rem] font-medium">
                Folder
                <select
                  value={note.folder_id ?? ''}
                  onChange={(e) => void store.moveNote(note.id, e.target.value || null)}
                  className="hairline h-11 rounded-xl bg-surface px-3 text-[0.95rem] font-normal"
                >
                  <option value="">No folder</option>
                  {liveFolders(folders).map((f) => (
                    <option key={f.id} value={f.id}>{folderPath(folders, f.id).map((p) => p.name).join(' / ')}</option>
                  ))}
                </select>
                {path && <span className="text-[0.78rem] font-normal text-ink-3">In {path}</span>}
              </label>
              <div>
                <p className="mb-1.5 text-[0.85rem] font-medium">Tags</p>
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {note.tags.length === 0 && <span className="text-[0.82rem] text-ink-3">No tags yet.</span>}
                  {note.tags.map((t) => (
                    <button key={t} onClick={() => void store.removeTag(note.id, t)} aria-label={`Remove tag ${t}`} className="rounded-lg bg-[var(--line)] px-2.5 py-1 text-[0.82rem] text-ink-2 hover:text-danger">#{t} ×</button>
                  ))}
                </div>
                <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void store.addTag(note.id, tag); setTag('') }}>
                  <input value={tag} onChange={(e) => setTag(e.target.value)} placeholder="Add a tag" aria-label="Add a tag" className="field-input h-10 min-w-0 flex-1 rounded-xl px-3 text-[0.92rem] outline-none" />
                  <Button size="sm" type="submit" variant="glass">Add</Button>
                </form>
              </div>
            </>
          )}
          <div className="flex flex-wrap gap-2 border-t border-line pt-4">
            {trashed ? (
              <>
                <Button variant="glass" onClick={() => { void store.restoreNote(note.id); setOpen(false) }}>Restore</Button>
                <Button variant="danger" onClick={() => { if (window.confirm('Delete this note permanently? This cannot be undone.')) { setOpen(false); onGone(); void store.deleteForever(note.id) } }}>Delete forever</Button>
              </>
            ) : (
              <Button variant="danger" onClick={trash}>Move to Trash</Button>
            )}
          </div>
        </div>
      </Sheet>
    </div>
  )
}
