import { getAllRecords, modifyRecord, openUserDatabase, putRecord } from '@/services/local'
import { normalizeBookmarkUrl } from '@/services/sync/bookmarkUrl'
import { MAX_BOOKMARK_NOTE, MAX_BOOKMARK_TITLE } from '@/services/sync/protocol'
import { cleanTags, defaultTitle, isLive } from './model'
import type { Bookmark } from './types'

export interface BookmarksSnapshot {
  ready: boolean
  error: string | null
  bookmarks: Bookmark[]
}

export type BookmarkDraft = Partial<Pick<Bookmark, 'title' | 'note' | 'tags' | 'starred'>> & { url: string }
export type BookmarkPatch = Partial<Pick<Bookmark, 'title' | 'note' | 'tags' | 'starred'>>

/** What happened when a link was added. `existing` means it was already saved, so nothing new was created. */
export type AddResult = { status: 'added' | 'existing'; bookmark: Bookmark } | { status: 'invalid' }

const now = () => new Date().toISOString()
const newId = () => crypto.randomUUID()

/** All bookmark logic, kept out of React so it can be tested directly. Mirrors TasksStore. */
export class BookmarksStore {
  private snapshot: BookmarksSnapshot = { ready: false, error: null, bookmarks: [] }
  private listeners = new Set<() => void>()
  private queue: Promise<unknown> = Promise.resolve()
  private db: IDBDatabase | null = null
  private channel: BroadcastChannel | null = null
  private disposed = false
  onLocalWrite: (() => void) | null = null

  constructor(readonly uid: string, private readonly instance = '') {}

  subscribe = (l: () => void) => {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }
  getSnapshot = () => this.snapshot
  private set(patch: Partial<BookmarksSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch }
    this.listeners.forEach((l) => l())
  }

  async init() {
    this.disposed = false
    try {
      this.db = await openUserDatabase(this.uid, undefined, this.instance)
      if (this.disposed) return
      await this.reload()
      if (typeof BroadcastChannel !== 'undefined') {
        this.channel = new BroadcastChannel(`sanctuary-bookmarks-${this.uid}${this.instance}`)
        this.channel.onmessage = () => void this.reload().catch(() => undefined)
      }
    } catch (error) {
      this.set({ ready: true, error: error instanceof Error ? error.message : 'Could not open your bookmarks on this device.' })
    }
  }

  dispose() {
    this.disposed = true
    this.channel?.close()
    this.listeners.clear()
  }

  private async reload() {
    if (!this.db || this.disposed) return
    this.set({ ready: true, error: null, bookmarks: await getAllRecords<Bookmark>(this.db, 'bookmarks') })
  }

  /** The sync engine calls this after it changes records, and other tabs are told to look again. */
  refresh = async () => {
    await this.reload()
    this.channel?.postMessage('changed')
  }

  private enqueue<T>(job: () => Promise<T>): Promise<T> {
    const run = this.queue.then(job, job)
    this.queue = run.catch(() => undefined)
    return run
  }
  private requireDb() {
    if (!this.db) throw new Error('Your bookmarks are not ready yet.')
    return this.db
  }
  private wrote(b: Bookmark) {
    const exists = this.snapshot.bookmarks.some((x) => x.id === b.id)
    this.set({ bookmarks: exists ? this.snapshot.bookmarks.map((x) => (x.id === b.id ? b : x)) : [...this.snapshot.bookmarks, b] })
    this.channel?.postMessage('changed')
    this.onLocalWrite?.()
  }

  getBookmark = (id: string) => this.snapshot.bookmarks.find((b) => b.id === id)
  findByUrl = (url: string) => this.snapshot.bookmarks.find((b) => isLive(b) && b.url === url)

  /**
   * Saves a link. The address is tidied and checked first: only web addresses are accepted. Saving a link that is
   * already saved returns the existing bookmark instead of making a copy.
   */
  add(draft: BookmarkDraft): Promise<AddResult> {
    const url = normalizeBookmarkUrl(draft.url)
    if (!url) return Promise.resolve({ status: 'invalid' })
    return this.enqueue(async (): Promise<AddResult> => {
      const existing = this.findByUrl(url)
      if (existing) return { status: 'existing', bookmark: existing }
      const stamp = now()
      const bookmark: Bookmark = {
        id: newId(), owner_id: this.uid, version: 1, created_at: stamp, updated_at: stamp, deleted_at: null,
        url,
        title: (draft.title ?? '').trim().slice(0, MAX_BOOKMARK_TITLE) || defaultTitle(url),
        note: (draft.note ?? '').slice(0, MAX_BOOKMARK_NOTE),
        tags: cleanTags(draft.tags ?? []),
        starred: draft.starred ?? false,
      }
      await putRecord(this.requireDb(), 'bookmarks', bookmark)
      this.wrote(bookmark)
      return { status: 'added', bookmark }
    })
  }

  /** Changes act on whatever is stored now, so two quick edits never undo each other. */
  private update(id: string, change: (b: Bookmark) => Bookmark): Promise<Bookmark | null> {
    return this.enqueue(async () => {
      const written = await modifyRecord<Bookmark>(this.requireDb(), 'bookmarks', id, (current) =>
        current ? { ...change(current), id: current.id, version: current.version + 1, updated_at: now() } : null,
      )
      if (written) this.wrote(written)
      return written
    })
  }

  edit = (id: string, patch: BookmarkPatch) =>
    this.update(id, (b) => ({
      ...b,
      ...(patch.title === undefined ? {} : { title: patch.title.trim().slice(0, MAX_BOOKMARK_TITLE) || defaultTitle(b.url) }),
      ...(patch.note === undefined ? {} : { note: patch.note.slice(0, MAX_BOOKMARK_NOTE) }),
      ...(patch.tags === undefined ? {} : { tags: cleanTags(patch.tags) }),
      ...(patch.starred === undefined ? {} : { starred: patch.starred }),
    }))
  setStarred = (id: string, starred: boolean) => this.edit(id, { starred })
  /** Never hard deleted, so the deletion can reach other devices. They are simply hidden. */
  remove = (id: string) => this.update(id, (b) => ({ ...b, deleted_at: now() }))
  restore = (id: string) => this.update(id, (b) => ({ ...b, deleted_at: null }))

  exportData() {
    return this.snapshot.bookmarks.filter(isLive).map(({ synced_fields: _s, ...rest }) => rest)
  }
}
