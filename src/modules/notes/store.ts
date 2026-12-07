import { closeAllDatabases, deleteRecordIf, getAllRecords, modifyRecord, openUserDatabase, putRecord } from '@/services/local'
import { canMoveFolder, extractPlainText, isBlank, normaliseTag } from './model'
import type { DocJSON, Folder, Note } from './types'

export interface NotesSnapshot {
  ready: boolean
  error: string | null
  /** Plain notes only. Journal entries are in `journal`, and `allNotes` has both. */
  notes: Note[]
  journal: Note[]
  allNotes: Note[]
  folders: Folder[]
  /** Bumped when another tab changed a note, so an open editor can reload it. */
  remoteRev: Record<string, number>
}

export type SaveResult =
  | { status: 'saved'; note: Note }
  | { status: 'conflict'; copy: Note }
  | { status: 'missing' }

export interface ContentPatch {
  title: string
  content: DocJSON | null
}

const now = () => new Date().toISOString()
const newId = () => crypto.randomUUID()

/**
 * All notes logic, with no React in it so it can be tested directly.
 * Writes are serialised through one queue, and every write reads the stored
 * record inside its own transaction, so stale copies never overwrite newer data.
 */
export class NotesStore {
  private snapshot: NotesSnapshot = { ready: false, error: null, notes: [], journal: [], allNotes: [], folders: [], remoteRev: {} }
  private listeners = new Set<() => void>()
  private queue: Promise<unknown> = Promise.resolve()
  private db: IDBDatabase | null = null
  private channel: BroadcastChannel | null = null
  /** Last seen edit id per note, to tell when another tab or the cloud changed the text. */
  private known = new Map<string, string>()
  private disposed = false
  /** Called after every local write so the sync engine can schedule an upload. */
  onLocalWrite: (() => void) | null = null

  constructor(readonly uid: string, private readonly instance = '') {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
  getSnapshot = () => this.snapshot

  /** `patch.notes` is accepted as the full list of stored notes of both kinds, then split. */
  private set(patch: Partial<Omit<NotesSnapshot, 'journal' | 'allNotes'>>) {
    const next: NotesSnapshot = { ...this.snapshot, ...patch }
    if (patch.notes) {
      next.allNotes = patch.notes
      next.notes = patch.notes.filter((n) => n.kind !== 'journal')
      next.journal = patch.notes.filter((n) => n.kind === 'journal')
    }
    this.snapshot = next
    this.listeners.forEach((l) => l())
  }

  async init() {
    this.disposed = false
    try {
      this.db = await openUserDatabase(this.uid, undefined, this.instance)
      if (this.disposed) return
      await this.reload(false)
      if (typeof BroadcastChannel !== 'undefined') {
        this.channel = new BroadcastChannel(`sanctuary-notes-${this.uid}${this.instance}`)
        this.channel.onmessage = () => void this.reload(true).catch(() => undefined)
      }
    } catch (error) {
      this.set({ ready: true, error: error instanceof Error ? error.message : 'Could not open your notes on this device.' })
    }
  }

  dispose() {
    this.disposed = true
    this.channel?.close()
    this.listeners.clear()
  }

  /** Re-read everything from disk. The sync engine calls this after it changes records. */
  refresh = async () => {
    await this.reload(true)
    // Other tabs share this database, so tell them to look again too.
    this.channel?.postMessage('changed')
  }

  get database() {
    return this.db
  }

  private async reload(fromOtherTab: boolean) {
    if (!this.db || this.disposed) return
    const [allNotes, folders] = await Promise.all([getAllRecords<Note>(this.db, 'notes'), getAllRecords<Folder>(this.db, 'folders')])
    const notes = allNotes.filter((n) => !n.purged_at)
    const remoteRev = { ...this.snapshot.remoteRev }
    for (const n of allNotes) {
      const knownEdit = this.known.get(n.id)
      if (fromOtherTab && knownEdit !== undefined && knownEdit !== n.edit_id) remoteRev[n.id] = (remoteRev[n.id] ?? 0) + 1
      this.known.set(n.id, n.edit_id)
    }
    this.set({ ready: true, error: null, notes, folders, remoteRev })
  }

  private enqueue<T>(job: () => Promise<T>): Promise<T> {
    const run = this.queue.then(job, job)
    this.queue = run.catch(() => undefined)
    return run
  }

  private requireDb() {
    if (!this.db) throw new Error('Your notes are not ready yet.')
    return this.db
  }

  private afterWrite() {
    this.channel?.postMessage('changed')
    this.onLocalWrite?.()
  }

  private upsertLocal<T extends { id: string }>(list: T[], record: T): T[] {
    return list.some((r) => r.id === record.id) ? list.map((r) => (r.id === record.id ? record : r)) : [...list, record]
  }

  private applyNote(note: Note) {
    this.known.set(note.id, note.edit_id)
    this.set({ notes: this.upsertLocal(this.snapshot.allNotes, note) })
  }
  private applyFolder(folder: Folder) {
    this.set({ folders: this.upsertLocal(this.snapshot.folders, folder) })
  }

  getNote = (id: string) => this.snapshot.allNotes.find((n) => n.id === id)

  // ----- notes -----

  createNote(init: Partial<Pick<Note, 'title' | 'folder_id' | 'tags' | 'content' | 'plain_text' | 'favourite' | 'pinned' | 'kind' | 'entry_date' | 'mood'>> = {}): Promise<Note> {
    return this.enqueue(async () => {
      const stamp = now()
      const note: Note = {
        id: newId(), owner_id: this.uid, version: 1, created_at: stamp, updated_at: stamp, deleted_at: null,
        title: '', content: null, plain_text: '', folder_id: null, tags: [], favourite: false, pinned: false, kind: 'note', entry_date: null, mood: null, content_rev: 1, purged_at: null, synced_rev: 0, edit_id: newId(), ...init,
      }
      await putRecord(this.requireDb(), 'notes', note)
      this.applyNote(note)
      this.afterWrite()
      return note
    })
  }

  /**
   * Save an edit from the editor. `baseEdit` is the edit id the editor last saw.
   * If the text has moved on (another tab saved it), the edit is kept as a
   * separate "Conflicted copy" so nothing is ever silently lost.
   */
  saveContent(id: string, patch: ContentPatch, baseEdit: string): Promise<SaveResult> {
    return this.enqueue(async () => {
      const db = this.requireDb()
      let conflictCopy: Note | null = null
      const written = await modifyRecord<Note>(db, 'notes', id, (current) => {
        if (!current) return null
        if (current.edit_id !== baseEdit) {
          const stamp = now()
          conflictCopy = {
            ...current, id: newId(), edit_id: newId(), version: 1, content_rev: 1, purged_at: null, synced_rev: 0, created_at: stamp, updated_at: stamp, deleted_at: null, pinned: false,
            title: `${patch.title.trim() || 'Untitled'} (Conflicted copy)`,
            content: patch.content, plain_text: extractPlainText(patch.content),
          }
          return null
        }
        return { ...current, title: patch.title, content: patch.content, plain_text: extractPlainText(patch.content), version: current.version + 1, content_rev: current.content_rev + 1, edit_id: newId(), updated_at: now() }
      })
      if (conflictCopy) {
        await putRecord(db, 'notes', conflictCopy)
        this.applyNote(conflictCopy)
        this.afterWrite()
        return { status: 'conflict', copy: conflictCopy }
      }
      if (!written) return { status: 'missing' }
      this.applyNote(written)
      this.afterWrite()
      return { status: 'saved', note: written }
    })
  }

  /** Metadata changes act on whatever is stored now, so they cannot clobber content. */
  private updateNote(id: string, change: (n: Note) => Note): Promise<Note | null> {
    return this.enqueue(async () => {
      const written = await modifyRecord<Note>(this.requireDb(), 'notes', id, (current) =>
        current ? { ...change(current), version: current.version + 1, updated_at: now() } : null,
      )
      if (written) {
        this.applyNote(written)
        this.afterWrite()
      }
      return written
    })
  }

  setFavourite = (id: string, favourite: boolean) => this.updateNote(id, (n) => ({ ...n, favourite }))
  updateMood = (id: string, mood: string | null) => this.updateNote(id, (n) => ({ ...n, mood }))
  setPinned = (id: string, pinned: boolean) => this.updateNote(id, (n) => ({ ...n, pinned }))
  moveNote = (id: string, folder_id: string | null) => this.updateNote(id, (n) => ({ ...n, folder_id }))
  trashNote = (id: string) => this.updateNote(id, (n) => ({ ...n, deleted_at: now(), pinned: false }))
  restoreNote = (id: string) => this.updateNote(id, (n) => ({ ...n, deleted_at: null }))

  addTag(id: string, raw: string) {
    const tag = normaliseTag(raw)
    if (!tag) return Promise.resolve(null)
    return this.updateNote(id, (n) => (n.tags.includes(tag) ? n : { ...n, tags: [...n.tags, tag].sort() }))
  }
  removeTag = (id: string, tag: string) => this.updateNote(id, (n) => ({ ...n, tags: n.tags.filter((t) => t !== tag) }))

  /**
   * Delete for good. A note the cloud has never seen is simply removed. Otherwise it
   * becomes an emptied tombstone, so the deletion reaches your other devices.
   */
  deleteForever(id: string) {
    return this.enqueue(async () => {
      await this.purge(id, () => true)
      this.afterWrite()
    })
  }

  private async purge(id: string, only: (n: Note) => boolean) {
    const db = this.requireDb()
    const removed = await deleteRecordIf<Note>(db, 'notes', id, (n) => only(n) && n.synced_rev === 0)
    if (removed) {
      this.known.delete(id)
      this.set({ notes: this.snapshot.allNotes.filter((n) => n.id !== id) })
      return true
    }
    const stamp = now()
    const written = await modifyRecord<Note>(db, 'notes', id, (n) =>
      n && only(n)
        ? { ...n, title: '', content: null, plain_text: '', tags: [], favourite: false, pinned: false, purged_at: stamp, deleted_at: n.deleted_at ?? stamp, version: n.version + 1, content_rev: n.content_rev + 1, edit_id: newId(), updated_at: stamp }
        : null,
    )
    if (written) {
      this.known.set(id, written.edit_id)
      this.set({ notes: this.snapshot.allNotes.filter((n) => n.id !== id) })
      return true
    }
    return false
  }

  emptyTrash() {
    const ids = this.snapshot.allNotes.filter((n) => n.deleted_at).map((n) => n.id)
    return Promise.all(ids.map((id) => this.deleteForever(id))).then(() => ids.length)
  }

  /** Remove a note that was created but never typed into. Safe against races: checked inside the transaction. */
  discardIfBlank(id: string) {
    return this.enqueue(async () => {
      const removed = await this.purge(id, (n) => isBlank(n) && n.tags.length === 0 && !n.mood)
      if (removed) this.afterWrite()
      return removed
    })
  }

  // ----- folders -----

  createFolder(name: string, parent_id: string | null = null): Promise<Folder | null> {
    const clean = name.trim().slice(0, 60)
    if (!clean) return Promise.resolve(null)
    return this.enqueue(async () => {
      const stamp = now()
      const folder: Folder = { id: newId(), owner_id: this.uid, version: 1, created_at: stamp, updated_at: stamp, deleted_at: null, name: clean, parent_id }
      await putRecord(this.requireDb(), 'folders', folder)
      this.applyFolder(folder)
      this.afterWrite()
      return folder
    })
  }

  private updateFolder(id: string, change: (f: Folder) => Folder | null): Promise<Folder | null> {
    return this.enqueue(async () => {
      const written = await modifyRecord<Folder>(this.requireDb(), 'folders', id, (current) => {
        const next = current ? change(current) : null
        return next ? { ...next, version: current!.version + 1, updated_at: now() } : null
      })
      if (written) {
        this.applyFolder(written)
        this.afterWrite()
      }
      return written
    })
  }

  renameFolder(id: string, name: string) {
    const clean = name.trim().slice(0, 60)
    return clean ? this.updateFolder(id, (f) => ({ ...f, name: clean })) : Promise.resolve(null)
  }

  /** Returns false (and changes nothing) if the move would put a folder inside itself. */
  async moveFolder(id: string, parent_id: string | null): Promise<boolean> {
    if (!canMoveFolder(this.snapshot.folders, id, parent_id)) return false
    return !!(await this.updateFolder(id, (f) => (canMoveFolder(this.snapshot.folders, id, parent_id) ? { ...f, parent_id } : null)))
  }

  /** Deleting a folder never deletes notes: its contents move up to its parent. */
  async deleteFolder(id: string) {
    const folder = this.snapshot.folders.find((f) => f.id === id)
    if (!folder) return
    const parent = folder.parent_id
    const childFolders = this.snapshot.folders.filter((f) => f.parent_id === id && !f.deleted_at)
    const inside = this.snapshot.allNotes.filter((n) => n.folder_id === id)
    for (const c of childFolders) await this.updateFolder(c.id, (f) => ({ ...f, parent_id: parent }))
    for (const n of inside) await this.moveNote(n.id, parent)
    await this.updateFolder(id, (f) => ({ ...f, deleted_at: now() }))
  }

  // ----- export -----

  exportData() {
    return { app: 'sanctuary', exported_at: now(), owner_id: this.uid, notes: this.snapshot.allNotes.filter((n) => !n.purged_at), folders: this.snapshot.folders.filter((f) => !f.deleted_at) }
  }
}

export async function disposeLocalDatabases() {
  await closeAllDatabases()
}
