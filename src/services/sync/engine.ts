import { getAllRecords, getMeta, getOutbox, getRecord, putRecord, setMeta, syncTransaction, type OutboxEntry } from '@/services/local'
import type { VaultKeyRecord } from '@/services/crypto/types'
import { MAX_PUSH_ITEMS, MAX_VAULT_PUSH_ITEMS, META_KEYS, TASK_FIELD_KEYS, BOOKMARK_FIELD_KEYS, FILE_FIELD_KEYS, type BookmarkFields, type BookmarkWire, type FileFields, type FileWire, type FolderWire, type NoteMeta, type NoteWire, type PullResponse, type PushResponse, type TaskFields, type TaskWire, type VaultItemWire, type VaultKeyRequest, type VaultKeyResponse, type WithSeq } from './protocol'

/** Local record shapes the engine reads. Kept structural so this file does not depend on the Notes module. */
type LocalNote = NoteWire & { owner_id: string; synced_rev: number; synced_meta?: NoteMeta; edit_id: string }
type LocalFolder = FolderWire & { owner_id: string }
type LocalTask = TaskWire & { owner_id: string; synced_fields?: TaskFields }
type LocalBookmark = BookmarkWire & { owner_id: string; synced_fields?: BookmarkFields }
type LocalFile = FileWire & { owner_id: string; synced_fields?: FileFields }
/** The bytes of a file on this device. `uploaded` turns true once the cloud has them. */
type LocalFileBlob = { id: string; owner_id: string; bytes: ArrayBuffer; type: string; uploaded: boolean }
/** `version` here is the server version this device last saw (0 until the first upload). The content is ciphertext. */
export type LocalVaultItem = Omit<VaultItemWire, 'version'> & { owner_id: string; synced_version: number }
/** A ciphertext copy parked while the vault was locked. `id` is local only, `original_id` is what its AAD was built with. */
export type LocalVaultConflict = Omit<VaultItemWire, 'version'> & { owner_id: string; original_id: string }
export const VAULT_KEY_META = 'vault_key'
const toWireVaultItem = (v: LocalVaultItem): VaultItemWire => ({ id: v.id, key_id: v.key_id, kind: v.kind, version: v.synced_version, created_at: v.created_at, updated_at: v.updated_at, deleted_at: v.deleted_at, iv: v.iv, ct: v.ct })

export type SyncStatus = 'idle' | 'syncing' | 'offline' | 'unavailable' | 'error'

export interface SyncSnapshot {
  status: SyncStatus
  /** ISO time of the last run that finished without errors. */
  lastSyncAt: string | null
  /** Changes on this device that the cloud has not confirmed yet. */
  pending: number
  message: string | null
  /** Counts cycles that finished without errors. Lets callers tell that a cycle really ran. */
  cycles: number
}

export interface SyncOptions {
  uid: string
  getDb: () => IDBDatabase | null
  getToken: (forceRefresh?: boolean) => Promise<string | null>
  /** Called after the engine changed local records, so the UI can reload them. */
  onChanged: () => Promise<void> | void
  fetchFn?: typeof fetch
  isOnline?: () => boolean
  newId?: () => string
  now?: () => string
}

class Unavailable extends Error {}
class AuthFailed extends Error {}
/** The server answered, but not with success. The status is shown so a stuck device can be diagnosed. */
class HttpFailed extends Error {
  constructor(readonly status: number, readonly detail = '') {
    super(`Sync request failed (${status})`)
  }
}

/** A short, safe description of why a cycle failed. Never includes note content. */
export function describeFailure(error: unknown): string {
  if (error instanceof HttpFailed) return `The server answered with status ${error.status}.${error.detail ? ` ${error.detail}` : ''}`
  if (error instanceof Error) return `${error.name}: ${error.message}`.slice(0, 140)
  return 'Unknown error.'
}

/** Keeps one upload well under the server's 6 MB request limit. */
const MAX_PUSH_BYTES = 2_500_000
/** Shown while files wait. Honest about why, and about what the person needs to do (nothing). */
export const FILES_NOT_READY_MESSAGE = 'File storage is not switched on yet. Your files are safe on this device and will upload on their own.'
const CURSOR = 'cursor'
const LAST_SYNC = 'last_sync_at'

const toWireNote = (n: LocalNote): NoteWire => ({
  id: n.id, version: n.version, content_rev: n.content_rev, created_at: n.created_at, updated_at: n.updated_at, deleted_at: n.deleted_at,
  purged_at: n.purged_at ?? null, title: n.title, content: n.content, plain_text: n.plain_text, folder_id: n.folder_id, tags: n.tags, favourite: n.favourite, pinned: n.pinned,
  kind: n.kind ?? 'note', entry_date: n.entry_date ?? null, mood: n.mood ?? null,
})
const toWireFolder = (f: LocalFolder): FolderWire => ({
  id: f.id, version: f.version, created_at: f.created_at, updated_at: f.updated_at, deleted_at: f.deleted_at, name: f.name, parent_id: f.parent_id,
})
const pickMeta = (n: NoteMeta): NoteMeta => ({ deleted_at: n.deleted_at, purged_at: n.purged_at ?? null, folder_id: n.folder_id, tags: n.tags, favourite: n.favourite, pinned: n.pinned, entry_date: n.entry_date ?? null, mood: n.mood ?? null })

/** Only the organising fields that differ from what the cloud last confirmed. A note never uploaded sends all of them. */
function metaChanges(n: LocalNote): Partial<NoteMeta> {
  const now = pickMeta(n)
  const base = n.synced_meta
  if (!base) return now
  const out: Partial<NoteMeta> = {}
  for (const key of META_KEYS) if (JSON.stringify(now[key]) !== JSON.stringify(base[key])) (out as Record<string, unknown>)[key] = now[key]
  return out
}

const toWireTask = (t: LocalTask): TaskWire => ({
  id: t.id, version: t.version, created_at: t.created_at, updated_at: t.updated_at, deleted_at: t.deleted_at, title: t.title, details: t.details,
  due_date: t.due_date, due_time: t.due_time, priority: t.priority, completed_at: t.completed_at, subtasks: t.subtasks, tags: t.tags,
})
const pickFields = (t: TaskFields): TaskFields => ({
  title: t.title, details: t.details, due_date: t.due_date, due_time: t.due_time, priority: t.priority, completed_at: t.completed_at,
  subtasks: t.subtasks, tags: t.tags, deleted_at: t.deleted_at,
})
/** Only the task fields that differ from what the cloud last confirmed. A task never uploaded sends everything. */
function taskChanges(t: LocalTask): Partial<TaskFields> {
  const now = pickFields(t)
  const base = t.synced_fields
  if (!base) return now
  const out: Partial<TaskFields> = {}
  for (const key of TASK_FIELD_KEYS) if (JSON.stringify(now[key]) !== JSON.stringify(base[key])) (out as Record<string, unknown>)[key] = now[key]
  return out
}

const toWireBookmark = (b: LocalBookmark): BookmarkWire => ({
  id: b.id, version: b.version, created_at: b.created_at, updated_at: b.updated_at, deleted_at: b.deleted_at, url: b.url, title: b.title, note: b.note, tags: b.tags, starred: b.starred,
})
const pickBookmarkFields = (b: BookmarkFields): BookmarkFields => ({ url: b.url, title: b.title, note: b.note, tags: b.tags, starred: b.starred, deleted_at: b.deleted_at })
/** Only the bookmark fields that differ from what the cloud last confirmed. A bookmark never uploaded sends everything. */
function bookmarkChanges(b: LocalBookmark): Partial<BookmarkFields> {
  const now = pickBookmarkFields(b)
  const base = b.synced_fields
  if (!base) return now
  const out: Partial<BookmarkFields> = {}
  for (const key of BOOKMARK_FIELD_KEYS) if (JSON.stringify(now[key]) !== JSON.stringify(base[key])) (out as Record<string, unknown>)[key] = now[key]
  return out
}

const toWireFile = (f: LocalFile): FileWire => ({
  id: f.id, version: f.version, created_at: f.created_at, updated_at: f.updated_at, deleted_at: f.deleted_at, name: f.name, content_type: f.content_type, size: f.size, note_id: f.note_id, tags: f.tags, starred: f.starred,
})
const pickFileFields = (f: FileFields): FileFields => ({ name: f.name, content_type: f.content_type, size: f.size, note_id: f.note_id, tags: f.tags, starred: f.starred, deleted_at: f.deleted_at })
/** Only the file fields that differ from what the cloud last confirmed. A file never uploaded sends everything. */
function fileChanges(f: LocalFile): Partial<FileFields> {
  const now = pickFileFields(f)
  const base = f.synced_fields
  if (!base) return now
  const out: Partial<FileFields> = {}
  for (const key of FILE_FIELD_KEYS) if (JSON.stringify(now[key]) !== JSON.stringify(base[key])) (out as Record<string, unknown>)[key] = now[key]
  return out
}

const stripSeq = <T extends { seq: number }>({ seq: _seq, ...rest }: T) => rest as Omit<T, 'seq'>

/**
 * Pushes this device's queued changes, then pulls everyone else's. Writes never wait for it:
 * if the network, the Worker or the account is unavailable, the app keeps working locally and
 * the queue simply waits.
 */
export class SyncEngine {
  private snapshot: SyncSnapshot = { status: 'idle', lastSyncAt: null, pending: 0, message: null, cycles: 0 }
  private listeners = new Set<() => void>()
  private timer: ReturnType<typeof setTimeout> | null = null
  private interval: ReturnType<typeof setInterval> | null = null
  private running: Promise<void> | null = null
  private failures = 0
  /** Records the server refused. Skipped until the next page load so they cannot loop forever. */
  private refused = new Set<string>()
  /** True when the cloud said file storage is not switched on yet. Files then wait on this device. */
  private filesNotReady = false
  private stopped = false
  private cleanup: (() => void)[] = []

  constructor(private readonly o: SyncOptions) {}

  subscribe = (l: () => void) => {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }
  getSnapshot = () => this.snapshot

  private set(patch: Partial<SyncSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch }
    this.listeners.forEach((l) => l())
  }

  private online = () => (this.o.isOnline ? this.o.isOnline() : typeof navigator === 'undefined' || navigator.onLine)

  start() {
    this.stopped = false
    const trigger = () => this.schedule(500)
    const onVisible = () => document.visibilityState === 'visible' && trigger()
    window.addEventListener('online', trigger)
    const onOffline = () => this.set({ status: 'offline' })
    window.addEventListener('offline', onOffline)
    document.addEventListener('visibilitychange', onVisible)
    this.interval = setInterval(() => this.schedule(0), 60_000)
    this.cleanup.push(() => {
      window.removeEventListener('online', trigger)
      window.removeEventListener('offline', onOffline)
      document.removeEventListener('visibilitychange', onVisible)
    })
    void this.loadMeta().then(() => this.schedule(300))
  }

  stop() {
    this.stopped = true
    if (this.timer) clearTimeout(this.timer)
    if (this.interval) clearInterval(this.interval)
    this.cleanup.forEach((c) => c())
    this.listeners.clear()
  }

  private async loadMeta() {
    const db = this.o.getDb()
    if (!db) return
    const [last, outbox] = await Promise.all([getMeta<string>(db, LAST_SYNC), getOutbox(db)])
    this.set({ lastSyncAt: last ?? null, pending: outbox.length })
  }

  /** Ask for a sync soon. Many calls in a row collapse into one. */
  schedule(delay = 3000) {
    if (this.stopped) return
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.syncNow(), delay)
    void this.refreshPending()
  }

  async refreshPending() {
    const db = this.o.getDb()
    if (db) this.set({ pending: (await getOutbox(db)).length })
  }

  /** Run one full cycle. Safe to call at any time and from several tabs: only one runs. */
  syncNow(): Promise<void> {
    if (this.running) return this.running
    const run = async () => {
      const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined
      if (!locks) return this.cycle()
      await locks.request(`sanctuary-sync-${this.o.uid}`, { ifAvailable: true }, async (lock) => {
        if (lock) await this.cycle()
      })
    }
    this.running = run().finally(() => {
      this.running = null
    })
    return this.running
  }

  private async cycle() {
    const db = this.o.getDb()
    if (!db || this.stopped) return
    if (!this.online()) {
      this.set({ status: 'offline' })
      return
    }
    this.set({ status: 'syncing', message: null })
    try {
      let changed = false
      let pushError: unknown = null
      this.filesNotReady = false
      try {
        changed = await this.pushAll(db)
        // The bytes go after the details, so the cloud always knows what a file is before it holds it.
        changed = (await this.uploadFiles(db)) || changed
      } catch (error) {
        // A failed upload must not stop this device from receiving what the cloud has, such as the vault key.
        if (error instanceof AuthFailed || error instanceof Unavailable || error instanceof TypeError) throw error
        pushError = error
      }
      changed = (await this.pullAll(db)) || changed
      if (pushError) throw pushError
      const stamp = (this.o.now ?? (() => new Date().toISOString()))()
      await setMeta(db, LAST_SYNC, stamp)
      this.failures = 0
      this.set({ status: 'idle', lastSyncAt: stamp, cycles: this.snapshot.cycles + 1, message: this.refused.size ? 'Some changes could not be uploaded.' : this.filesNotReady ? FILES_NOT_READY_MESSAGE : null })
      if (changed) await this.o.onChanged()
    } catch (error) {
      if (error instanceof Unavailable) {
        this.set({ status: 'unavailable', message: 'Cloud sync is not available right now. Your notes are safe on this device.' })
      } else if (error instanceof AuthFailed) {
        this.set({ status: 'error', message: 'Please sign in again to resume sync.' })
      } else if (error instanceof TypeError) {
        this.set({ status: 'offline', message: null })
      } else {
        this.failures++
        this.set({ status: 'error', message: `Sync hit a problem and will try again shortly. ${describeFailure(error)}` })
        this.schedule(Math.min(300_000, 5_000 * 2 ** this.failures))
      }
    } finally {
      await this.refreshPending()
    }
  }

  // ----- network -----

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const doFetch = this.o.fetchFn ?? fetch
    for (const force of [false, true]) {
      const token = await this.o.getToken(force)
      if (!token) throw new AuthFailed()
      const res = await doFetch(path, { ...init, headers: { ...(init.headers ?? {}), authorization: `Bearer ${token}`, 'content-type': 'application/json' } })
      if (res.status === 401 && !force) continue
      if (res.status === 401) throw new AuthFailed()
      const type = res.headers.get('content-type') ?? ''
      // The app shell answers unknown paths with HTML. That means there is no API here.
      if (!type.includes('application/json') || res.status === 404) throw new Unavailable()
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { detail?: unknown } | null
        throw new HttpFailed(res.status, typeof body?.detail === 'string' ? body.detail.slice(0, 160) : '')
      }
      return (await res.json()) as T
    }
    throw new AuthFailed()
  }

  // ----- push -----

  private async pushAll(db: IDBDatabase): Promise<boolean> {
    let changed = false
    for (let round = 0; round < 200; round++) {
      const entries = (await getOutbox(db)).filter((e) => e.store !== 'file_blobs' && !this.refused.has(e.key)).sort((a, b) => a.n - b.n)
      if (entries.length === 0) break
      const batch = { notes: [] as { entry: OutboxEntry; record: LocalNote }[], folders: [] as { entry: OutboxEntry; record: LocalFolder }[], tasks: [] as { entry: OutboxEntry; record: LocalTask }[], bookmarks: [] as { entry: OutboxEntry; record: LocalBookmark }[], files: [] as { entry: OutboxEntry; record: LocalFile }[], vault: [] as { entry: OutboxEntry; record: LocalVaultItem }[] }
      let bytes = 0
      for (const entry of entries) {
        if (batch.notes.length >= MAX_PUSH_ITEMS || batch.folders.length >= MAX_PUSH_ITEMS || batch.tasks.length >= MAX_PUSH_ITEMS || batch.bookmarks.length >= MAX_PUSH_ITEMS || batch.files.length >= MAX_PUSH_ITEMS || batch.vault.length >= MAX_VAULT_PUSH_ITEMS || bytes > MAX_PUSH_BYTES) break
        if (entry.store === 'notes') {
          const record = await getRecord<LocalNote>(db, 'notes', entry.id)
          if (record) {
            bytes += JSON.stringify(record.content ?? '').length + record.plain_text.length + record.title.length
            if (batch.notes.length > 0 && bytes > MAX_PUSH_BYTES) break
            batch.notes.push({ entry, record })
          }
          else await syncTransaction(db, 'notes', entry.id, (_c, e) => ({ clearOutbox: e?.n === entry.n }))
        } else if (entry.store === 'vault_items') {
          const record = await getRecord<LocalVaultItem>(db, 'vault_items', entry.id)
          if (record) {
            bytes += record.ct.length
            if (batch.vault.length > 0 && bytes > MAX_PUSH_BYTES) break
            batch.vault.push({ entry, record })
          } else await syncTransaction(db, 'vault_items', entry.id, (_c, e) => ({ clearOutbox: e?.n === entry.n }))
        } else if (entry.store === 'tasks') {
          const record = await getRecord<LocalTask>(db, 'tasks', entry.id)
          if (record) batch.tasks.push({ entry, record })
          else await syncTransaction(db, 'tasks', entry.id, (_c, e) => ({ clearOutbox: e?.n === entry.n }))
        } else if (entry.store === 'bookmarks') {
          const record = await getRecord<LocalBookmark>(db, 'bookmarks', entry.id)
          if (record) batch.bookmarks.push({ entry, record })
          else await syncTransaction(db, 'bookmarks', entry.id, (_c, e) => ({ clearOutbox: e?.n === entry.n }))
        } else if (entry.store === 'files') {
          const record = await getRecord<LocalFile>(db, 'files', entry.id)
          if (record) batch.files.push({ entry, record })
          else await syncTransaction(db, 'files', entry.id, (_c, e) => ({ clearOutbox: e?.n === entry.n }))
        } else {
          const record = await getRecord<LocalFolder>(db, 'folders', entry.id)
          if (record) batch.folders.push({ entry, record })
          else await syncTransaction(db, 'folders', entry.id, (_c, e) => ({ clearOutbox: e?.n === entry.n }))
        }
      }
      if (batch.notes.length === 0 && batch.folders.length === 0 && batch.tasks.length === 0 && batch.bookmarks.length === 0 && batch.files.length === 0 && batch.vault.length === 0) continue

      const response = await this.request<PushResponse>('/api/sync/push', {
        method: 'POST',
        body: JSON.stringify({
          notes: batch.notes.map((b) => ({ record: toWireNote(b.record), base_rev: b.record.synced_rev ?? 0, meta: metaChanges(b.record) })),
          folders: batch.folders.map((b) => ({ record: toWireFolder(b.record) })),
          tasks: batch.tasks.map((b) => ({ record: toWireTask(b.record), fields: taskChanges(b.record) })),
          ...(batch.bookmarks.length ? { bookmarks: batch.bookmarks.map((b) => ({ record: toWireBookmark(b.record), fields: bookmarkChanges(b.record) })) } : {}),
          ...(batch.files.length ? { files: batch.files.map((b) => ({ record: toWireFile(b.record), fields: fileChanges(b.record) })) } : {}),
          ...(batch.vault.length ? { vault_items: batch.vault.map((b) => ({ record: toWireVaultItem(b.record), base_version: b.record.synced_version })) } : {}),
        }),
      })
      for (const sent of batch.folders) {
        const result = response.folders.find((r) => r.id === sent.record.id)
        if (!result || result.status === 'rejected' || !result.record) {
          this.refused.add(sent.entry.key)
          continue
        }
        const server = stripSeq(result.record)
        await syncTransaction<LocalFolder>(db, 'folders', sent.record.id, (current, entry) => {
          if (!current) return { clearOutbox: entry?.n === sent.entry.n }
          const unchanged = entry?.n === sent.entry.n
          return unchanged ? { record: { ...current, ...server }, clearOutbox: true } : {}
        })
        changed = true
      }
      for (const sent of batch.vault) {
        const result = (response.vault_items ?? []).find((r) => r.id === sent.record.id)
        if (!result || result.status === 'rejected' || !result.record) {
          this.refused.add(sent.entry.key)
          continue
        }
        await this.applyPushedVault(db, sent, result.status, stripSeq(result.record))
        changed = true
      }
      for (const sent of batch.tasks) {
        const result = (response.tasks ?? []).find((r) => r.id === sent.record.id)
        if (!result || result.status === 'rejected' || !result.record) {
          this.refused.add(sent.entry.key)
          continue
        }
        const server = stripSeq(result.record)
        await syncTransaction<LocalTask>(db, 'tasks', sent.record.id, (current, entry) => {
          if (!current) return { clearOutbox: entry?.n === sent.entry.n }
          if (entry?.n === sent.entry.n) return { record: { ...current, ...server, owner_id: current.owner_id, synced_fields: pickFields(server) }, clearOutbox: true }
          // Changed again while uploading: keep the newer local values, and remember what the cloud accepted from us.
          return { record: { ...current, synced_fields: pickFields(sent.record) } }
        })
        changed = true
      }
      for (const sent of batch.bookmarks) {
        const result = (response.bookmarks ?? []).find((r) => r.id === sent.record.id)
        if (!result || result.status === 'rejected' || !result.record) {
          this.refused.add(sent.entry.key)
          continue
        }
        const server = stripSeq(result.record)
        await syncTransaction<LocalBookmark>(db, 'bookmarks', sent.record.id, (current, entry) => {
          if (!current) return { clearOutbox: entry?.n === sent.entry.n }
          if (entry?.n === sent.entry.n) return { record: { ...current, ...server, owner_id: current.owner_id, synced_fields: pickBookmarkFields(server) }, clearOutbox: true }
          return { record: { ...current, synced_fields: pickBookmarkFields(sent.record) } }
        })
        changed = true
      }
      for (const sent of batch.files) {
        const result = (response.files ?? []).find((r) => r.id === sent.record.id)
        if (!result || result.status === 'rejected' || !result.record) {
          this.refused.add(sent.entry.key)
          continue
        }
        const server = stripSeq(result.record)
        await syncTransaction<LocalFile>(db, 'files', sent.record.id, (current, entry) => {
          if (!current) return { clearOutbox: entry?.n === sent.entry.n }
          if (entry?.n === sent.entry.n) return { record: { ...current, ...server, owner_id: current.owner_id, synced_fields: pickFileFields(server) }, clearOutbox: true }
          return { record: { ...current, synced_fields: pickFileFields(sent.record) } }
        })
        changed = true
      }
      for (const sent of batch.notes) {
        const result = response.notes.find((r) => r.id === sent.record.id)
        if (!result || result.status === 'rejected' || !result.record) {
          this.refused.add(sent.entry.key)
          continue
        }
        await this.applyPushed(db, sent, result.status, stripSeq(result.record))
        changed = true
      }
    }
    return changed
  }

  private async applyPushedVault(db: IDBDatabase, sent: { entry: OutboxEntry; record: LocalVaultItem }, status: 'ok' | 'conflict', server: VaultItemWire) {
    await syncTransaction<LocalVaultItem>(db, 'vault_items', sent.record.id, (current, entry) => {
      if (!current) return { clearOutbox: entry?.n === sent.entry.n }
      const unchanged = entry?.n === sent.entry.n
      if (status === 'ok') {
        // Accepted. If it was edited again while uploading, keep the newer ciphertext and its place in the queue.
        return unchanged ? { record: { ...current, synced_version: server.version }, clearOutbox: true } : { record: { ...current, synced_version: server.version } }
      }
      // Someone else changed it first. We cannot merge ciphertext, and the vault may be locked, so park this
      // device's copy under its original id. The next unlock turns it into a "Conflicted copy".
      const { synced_version: _v, ...copy } = sent.record
      const adopted: LocalVaultItem = { ...current, ...server, owner_id: current.owner_id, synced_version: server.version }
      return { record: adopted, clearOutbox: true, extra: [{ store: 'vault_conflicts', record: { ...copy, id: `parked-${(this.o.newId ?? (() => crypto.randomUUID()))()}`, original_id: sent.record.id } }] }
    })
  }

  private async applyPushed(db: IDBDatabase, sent: { entry: OutboxEntry; record: LocalNote }, status: 'ok' | 'conflict', server: NoteWire) {
    const sentRev = sent.record.content_rev
    const newId = this.o.newId ?? (() => crypto.randomUUID())
    const copyId = newId()
    const freshEdit = newId()
    const stamp = (this.o.now ?? (() => new Date().toISOString()))()
    await syncTransaction<LocalNote>(db, 'notes', sent.record.id, (current, entry) => {
      if (!current) return { clearOutbox: entry?.n === sent.entry.n }
      const wroteSince = !!entry && entry.n !== sent.entry.n
      const editedSince = current.content_rev !== sentRev
      // The text only counts as changed here if the cloud's revision is not the one we sent.
      const editId = server.content_rev === sentRev ? current.edit_id : freshEdit
      const adoptContent = { title: server.title, content: server.content, plain_text: server.plain_text, content_rev: server.content_rev, synced_rev: server.content_rev, synced_meta: pickMeta(sent.record), edit_id: editId }
      const confirmed = pickMeta(server)

      if (status === 'conflict') {
        if (server.purged_at) return { record: { ...current, ...server, owner_id: current.owner_id, synced_rev: server.content_rev, synced_meta: confirmed, edit_id: freshEdit }, clearOutbox: true }
        // Keep what this device wrote as its own note, and take the cloud text for the original.
        const copy: LocalNote = {
          ...current, id: copyId, edit_id: newId(), version: 1, content_rev: 1, synced_rev: 0, purged_at: null, deleted_at: null, pinned: false,
          created_at: stamp, updated_at: stamp, title: `${current.title.trim() || 'Untitled'} (Conflicted copy)`,
        }
        return {
          record: { ...current, ...server, owner_id: current.owner_id, synced_rev: server.content_rev, synced_meta: confirmed, edit_id: freshEdit },
          clearOutbox: true,
          extra: [{ store: 'notes', record: copy as never, queue: true }],
        }
      }
      if (!editedSince && !wroteSince) return { record: { ...current, ...server, owner_id: current.owner_id, synced_rev: server.content_rev, synced_meta: confirmed, edit_id: editId }, clearOutbox: true }
      if (!editedSince) return { record: { ...current, ...adoptContent } }
      if (server.content_rev === sentRev) return { record: { ...current, synced_rev: sentRev, synced_meta: pickMeta(sent.record) } }
      return {}
    })
  }

  // ----- pull -----

  private async pullAll(db: IDBDatabase): Promise<boolean> {
    let changed = false
    let cursor = (await getMeta<number>(db, CURSOR)) ?? 0
    for (let page = 0; page < 500; page++) {
      const res = await this.request<PullResponse>(`/api/sync/pull?since=${cursor}&limit=100`)
      if (res.vault_key) changed = (await this.applyVaultKey(db, res.vault_key.record)) || changed
      for (const f of res.folders) changed = (await this.applyFolder(db, f)) || changed
      for (const n of res.notes) changed = (await this.applyNote(db, n)) || changed
      for (const t of res.tasks ?? []) changed = (await this.applyTask(db, t)) || changed
      for (const b of res.bookmarks ?? []) changed = (await this.applyBookmark(db, b)) || changed
      for (const f of res.files ?? []) changed = (await this.applyFile(db, f)) || changed
      for (const v of res.vault_items ?? []) changed = (await this.applyVaultItem(db, v)) || changed
      cursor = res.cursor
      await setMeta(db, CURSOR, cursor)
      if (!res.more) break
    }
    return changed
  }

  private async applyNote(db: IDBDatabase, remote: WithSeq<NoteWire>): Promise<boolean> {
    const server = stripSeq(remote)
    let wrote = false
    await syncTransaction<LocalNote>(db, 'notes', remote.id, (current, entry) => {
      if (entry) return {} // this device has changes waiting: the upload will settle it
      if (!current && server.purged_at) return {}
      if (current && current.synced_rev === server.content_rev && current.updated_at === server.updated_at && current.deleted_at === server.deleted_at && current.purged_at === server.purged_at) return {}
      wrote = true
      const sameText = !!current && current.synced_rev === server.content_rev
      return { record: { ...server, owner_id: this.o.uid, synced_rev: server.content_rev, synced_meta: pickMeta(server), edit_id: sameText ? current.edit_id : (this.o.newId ?? (() => crypto.randomUUID()))() } }
    })
    return wrote
  }

  private async applyTask(db: IDBDatabase, remote: WithSeq<TaskWire>): Promise<boolean> {
    const server = stripSeq(remote)
    let wrote = false
    await syncTransaction<LocalTask>(db, 'tasks', remote.id, (current, entry) => {
      if (entry) return {}
      if (current && current.updated_at === server.updated_at && JSON.stringify(pickFields(current)) === JSON.stringify(pickFields(server))) return {}
      wrote = true
      return { record: { ...server, owner_id: this.o.uid, synced_fields: pickFields(server) } }
    })
    return wrote
  }

  private async applyBookmark(db: IDBDatabase, remote: WithSeq<BookmarkWire>): Promise<boolean> {
    const server = stripSeq(remote)
    let wrote = false
    await syncTransaction<LocalBookmark>(db, 'bookmarks', remote.id, (current, entry) => {
      if (entry) return {}
      if (current && current.updated_at === server.updated_at && JSON.stringify(pickBookmarkFields(current)) === JSON.stringify(pickBookmarkFields(server))) return {}
      wrote = true
      return { record: { ...server, owner_id: this.o.uid, synced_fields: pickBookmarkFields(server) } }
    })
    return wrote
  }

  private async applyFile(db: IDBDatabase, remote: WithSeq<FileWire>): Promise<boolean> {
    const server = stripSeq(remote)
    let wrote = false
    await syncTransaction<LocalFile>(db, 'files', remote.id, (current, entry) => {
      if (entry) return {}
      if (current && current.updated_at === server.updated_at && JSON.stringify(pickFileFields(current)) === JSON.stringify(pickFileFields(server))) return {}
      wrote = true
      return { record: { ...server, owner_id: this.o.uid, synced_fields: pickFileFields(server) } }
    })
    return wrote
  }

  // ----- file bytes -----

  /**
   * Uploads the bytes of files saved on this device, oldest first. A connection that drops, a busy server or a
   * cloud without file storage never loses anything: the bytes stay here and the entry stays queued.
   */
  private async uploadFiles(db: IDBDatabase): Promise<boolean> {
    const entries = (await getOutbox(db)).filter((e) => e.store === 'file_blobs' && !this.refused.has(e.key)).sort((a, b) => a.n - b.n)
    let changed = false
    for (const entry of entries) {
      if (this.refused.has(`files:${entry.id}`)) continue // the cloud refused this file's details, so its bytes would have no home
      const blob = await getRecord<LocalFileBlob>(db, 'file_blobs', entry.id)
      if (!blob) {
        await syncTransaction(db, 'file_blobs', entry.id, (_c, e) => ({ clearOutbox: e?.n === entry.n }))
        continue
      }
      const outcome = await this.putBlob(entry.id, blob)
      if (outcome === 'not_ready') {
        this.filesNotReady = true
        break
      }
      if (outcome === 'busy') break
      if (outcome === 'refused') {
        this.refused.add(entry.key)
        continue
      }
      await syncTransaction<LocalFileBlob>(db, 'file_blobs', entry.id, (current, e) => {
        if (!current) return { clearOutbox: e?.n === entry.n }
        return { record: { ...current, uploaded: true }, clearOutbox: e?.n === entry.n }
      })
      changed = true
    }
    return changed
  }

  private async putBlob(id: string, blob: LocalFileBlob): Promise<'ok' | 'not_ready' | 'busy' | 'refused'> {
    const doFetch = this.o.fetchFn ?? fetch
    for (const force of [false, true]) {
      const token = await this.o.getToken(force)
      if (!token) throw new AuthFailed()
      const res = await doFetch(`/api/files/${encodeURIComponent(id)}`, { method: 'PUT', headers: { authorization: `Bearer ${token}`, 'content-type': blob.type }, body: blob.bytes })
      if (res.status === 401 && !force) continue
      if (res.status === 401) throw new AuthFailed()
      if (res.ok) return 'ok'
      const body = (await res.json().catch(() => null)) as { error?: unknown } | null
      if (res.status === 503 && body?.error === 'files_not_ready') return 'not_ready'
      if (res.status === 429) return 'busy'
      if (res.status >= 400 && res.status < 500) return 'refused'
      throw new HttpFailed(res.status)
    }
    throw new AuthFailed()
  }

  /** Fetches a file's bytes from the cloud and keeps a copy on this device, so it opens offline next time. */
  async downloadFile(id: string): Promise<{ bytes: ArrayBuffer; type: string }> {
    const db = this.o.getDb()
    if (!db) throw new Error('Your files are not ready yet.')
    const doFetch = this.o.fetchFn ?? fetch
    for (const force of [false, true]) {
      const token = await this.o.getToken(force)
      if (!token) throw new AuthFailed()
      const res = await doFetch(`/api/files/${encodeURIComponent(id)}`, { headers: { authorization: `Bearer ${token}` } })
      if (res.status === 401 && !force) continue
      if (res.status === 401) throw new AuthFailed()
      if (!res.ok) throw new HttpFailed(res.status)
      const bytes = await res.arrayBuffer()
      const type = (res.headers.get('content-type') ?? 'application/octet-stream').split(';')[0].trim()
      await putRecord(db, 'file_blobs', { id, owner_id: this.o.uid, bytes, type, uploaded: true } satisfies LocalFileBlob, { track: false })
      return { bytes, type }
    }
    throw new AuthFailed()
  }

  private async applyVaultItem(db: IDBDatabase, remote: WithSeq<VaultItemWire>): Promise<boolean> {
    const server = stripSeq(remote)
    let wrote = false
    await syncTransaction<LocalVaultItem>(db, 'vault_items', remote.id, (current, entry) => {
      if (entry) return {}
      if (current && current.synced_version === server.version) return {}
      wrote = true
      const { version, ...rest } = server
      return { record: { ...rest, owner_id: this.o.uid, synced_version: version } }
    })
    return wrote
  }

  /**
   * The wrapped vault key arrived. A different key id means the vault was reset on another device:
   * everything encrypted under the old key is unreadable for good, so it is removed here too.
   */
  private async applyVaultKey(db: IDBDatabase, remote: VaultKeyRecord): Promise<boolean> {
    const local = await getMeta<VaultKeyRecord>(db, VAULT_KEY_META)
    if (local && local.key_id === remote.key_id && local.key_version >= remote.key_version) return false
    if (local && local.key_id !== remote.key_id) await purgeVaultData(db)
    await setMeta(db, VAULT_KEY_META, remote)
    return true
  }

  /** Create, change or reset the wrapped vault key. Needs a connection: this is what keeps two devices from making two vaults. */
  async vaultKey(req: VaultKeyRequest): Promise<VaultKeyResponse> {
    return this.request<VaultKeyResponse>('/api/vault/key', { method: 'POST', body: JSON.stringify(req) })
  }

  private async applyFolder(db: IDBDatabase, remote: WithSeq<FolderWire>): Promise<boolean> {
    const server = stripSeq(remote)
    let wrote = false
    await syncTransaction<LocalFolder>(db, 'folders', remote.id, (current, entry) => {
      if (entry) return {}
      if (current && current.updated_at === server.updated_at && current.deleted_at === server.deleted_at && current.name === server.name && current.parent_id === server.parent_id) return {}
      wrote = true
      return { record: { ...server, owner_id: this.o.uid } }
    })
    return wrote
  }

  /** Used by Settings to decide whether it is safe to remove local data. */
  async pendingCount(): Promise<number> {
    const db = this.o.getDb()
    return db ? (await getOutbox(db)).length : 0
  }

  /** For tests and diagnostics. */
  async allNotes() {
    const db = this.o.getDb()
    return db ? getAllRecords<LocalNote>(db, 'notes') : []
  }
}

/** Remove every vault item, parked conflict and queued vault upload from this device. */
export async function purgeVaultData(db: IDBDatabase): Promise<void> {
  const tx = db.transaction(['vault_items', 'vault_conflicts', 'outbox'], 'readwrite')
  tx.objectStore('vault_items').clear()
  tx.objectStore('vault_conflicts').clear()
  const outbox = tx.objectStore('outbox')
  const request = outbox.openCursor()
  request.onsuccess = () => {
    const cursor = request.result
    if (!cursor) return
    if ((cursor.value as OutboxEntry).store === 'vault_items') cursor.delete()
    cursor.continue()
  }
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
}
