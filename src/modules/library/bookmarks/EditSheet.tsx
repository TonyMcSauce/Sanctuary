import { useState, type FormEvent } from 'react'
import { MAX_BOOKMARK_NOTE, MAX_BOOKMARK_TITLE } from '@/services/sync/protocol'
import { hostOf } from '@/services/sync/bookmarkUrl'
import { Button, Field, Sheet } from '@/ui'
import { TrashIcon } from '@/ui/icons'
import type { BookmarkPatch } from './store'
import type { Bookmark } from './types'

/** Edit a saved link. The address itself is not editable: to change it, save a new link and delete this one. */
export function EditSheet({ bookmark, onClose, onSave, onDelete }: { bookmark: Bookmark | null; onClose: () => void; onSave: (patch: BookmarkPatch) => void; onDelete: () => void }) {
  return (
    <Sheet open={!!bookmark} onClose={onClose} title="Edit bookmark">
      {bookmark && <EditForm key={bookmark.id} bookmark={bookmark} onSave={onSave} onDelete={onDelete} />}
    </Sheet>
  )
}

function EditForm({ bookmark, onSave, onDelete }: { bookmark: Bookmark; onSave: (patch: BookmarkPatch) => void; onDelete: () => void }) {
  const [title, setTitle] = useState(bookmark.title)
  const [note, setNote] = useState(bookmark.note)
  const [tags, setTags] = useState(bookmark.tags.join(', '))
  const submit = (e: FormEvent) => {
    e.preventDefault()
    onSave({ title, note, tags: tags.split(',') })
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <p className="truncate text-[0.85rem] text-ink-3" title={bookmark.url}>
        {hostOf(bookmark.url)}
      </p>
      <Field label="Title" value={title} maxLength={MAX_BOOKMARK_TITLE} onChange={(e) => setTitle(e.target.value)} />
      <div>
        <label htmlFor="bm-note" className="mb-1.5 block text-[0.82rem] font-medium text-ink-2">
          Why you saved it
        </label>
        <textarea
          id="bm-note"
          value={note}
          maxLength={MAX_BOOKMARK_NOTE}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          placeholder="A line to remind future you"
          className="field-input w-full resize-none rounded-2xl px-4 py-3 text-[0.95rem] outline-none"
        />
      </div>
      <Field label="Tags" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="reading, recipes" hint="Separate tags with commas." />
      <div className="flex items-center justify-between gap-3 pt-1">
        <Button type="button" variant="danger" icon={<TrashIcon size={18} />} onClick={onDelete}>
          Delete
        </Button>
        <Button type="submit">Save</Button>
      </div>
    </form>
  )
}
