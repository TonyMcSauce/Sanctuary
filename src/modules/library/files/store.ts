import { getAllRecords, getOutbox, getRecord, modifyRecord, openUserDatabase, putRecord, putRecords } from '@/services/local'
import { MAX_FILE_BYTES } from '@/services/sync/protocol'
import { cleanTags } from '../bookmarks/model'
import { cleanFileName, cleanType, formatSize, INLINE_TYPES, isLive, MAX_FILE_LABEL } from './model'
import type { FileBlob, LibraryFile } from './types'

export interface FilesSnapshot {
  ready: boolean
  error: string | null
  files: LibraryFile[]
  /** Files whose bytes have not reached the cloud yet. They are safe on this device and upload on their own. */
  waiting: string[]
}

export type FilePatch = Partial<Pick<LibraryFile, 'name' | 'tags' | 'starred' | 'note_id'>>

/** What happened when a file was added. The messages are written to be shown to people as they are. */
export type AddFileResult =
  | { status: 'added'; file: LibraryFile }
  | { status: 'too_large'; message: string }
  | { status: 'empty'; message: string }
  | { status: 'failed'; message: string }

/** Bytes fetched from the cloud for a file this device does not have yet. Set by the sync engine. */
export type FileDownloader = (id: string) => Promise<{ bytes: ArrayBuffer; type: string }>

const now = () => new Date().toISOString()
const newId = () => crypto.randomUUID()

/** All file logic, kept out of React so it can be tested directly. Mirrors BookmarksStore. */
export class FilesStore {
  private snapshot: FilesSnapshot = { ready: false, error: null, files: [], waiting: [] }
  private listeners = new Set<() => void>()
  private queue: Promise<unknown> = Promise.resolve()
  private db: IDBDatabase | null = null
  private channel: BroadcastChannel | null = null
  private disposed = false
  onLocalWrite: (() => void) | null = null
  download: FileDownloader | null = null

  constructor(readonly uid: string, private readonly instance = '') {}

  subscribe = (l: () => void) => {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }
  getSnapshot = () => this.snapshot
  private set(patch: Partial<FilesSnapshot>) {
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
        this.channel = new BroadcastChannel(`sanctuary-files-${this.uid}${this.instance}`)
        this.channel.onmessage = () => void this.reload().catch(() => undefined)
      }
    } catch (error) {
      this.set({ ready: true, error: error instanceof Error ? error.message : 'Could not open your files on this device.' })
    }
  }

  dispose() {
    this.disposed = true
    this.channel?.close()
    this.listeners.clear()
  }

  private async reload() {
    if (!this.db || this.disposed) return
    const [files, outbox] = await Promise.all([getAllRecords<LibraryFile>(this.db, 'files'), getOutbox(this.db)])
    // The queue is small, so it is read instead of loading every file's bytes just to see which are waiting.
    const waiting = outbox.filter((e) => e.store === 'file_blobs').map((e) => e.id)
    this.set({ ready: true, error: null, files, waiting })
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
    if (!this.db) throw new Error('Your files are not ready yet.')
    return this.db
  }
  private wrote(f: LibraryFile) {
    const exists = this.snapshot.files.some((x) => x.id === f.id)
    this.set({ files: exists ? this.snapshot.files.map((x) => (x.id === f.id ? f : x)) : [...this.snapshot.files, f] })
    this.channel?.postMessage('changed')
    this.onLocalWrite?.()
  }

  getFile = (id: string) => this.snapshot.files.find((f) => f.id === id)
  isWaiting = (id: string) => this.snapshot.waiting.includes(id)

  /**
   * Keeps a file on this device and queues it to upload. Details and bytes are saved together, so a file is never
   * listed without its bytes. It works offline: the upload simply waits for a connection.
   */
  add(source: Blob & { name?: string }, options: { note_id?: string | null } = {}): Promise<AddFileResult> {
    if (source.size === 0) return Promise.resolve({ status: 'empty', message: `${cleanFileName(source.name, 'That file')} is empty, so there is nothing to save.` })
    if (source.size > MAX_FILE_BYTES) {
      return Promise.resolve({ status: 'too_large', message: `${cleanFileName(source.name, 'That file')} is ${formatSize(source.size)}. Files can be up to ${MAX_FILE_LABEL}.` })
    }
    return this.enqueue(async (): Promise<AddFileResult> => {
      try {
        const bytes = await source.arrayBuffer()
        // Trust the bytes we actually hold, not the size the browser reported.
        if (bytes.byteLength === 0) return { status: 'empty', message: `${cleanFileName(source.name, 'That file')} is empty, so there is nothing to save.` }
        if (bytes.byteLength > MAX_FILE_BYTES) return { status: 'too_large', message: `That file is ${formatSize(bytes.byteLength)}. Files can be up to ${MAX_FILE_LABEL}.` }
        const stamp = now()
        const type = cleanType(source.type)
        const file: LibraryFile = {
          id: newId(), owner_id: this.uid, version: 1, created_at: stamp, updated_at: stamp, deleted_at: null,
          name: cleanFileName(source.name), content_type: type, size: bytes.byteLength, note_id: options.note_id ?? null, tags: [], starred: false,
        }
        const blob: FileBlob = { id: file.id, owner_id: this.uid, bytes, type, uploaded: false }
        await putRecords(this.requireDb(), [{ store: 'files', record: file }, { store: 'file_blobs', record: blob }])
        this.wrote(file)
        await this.reload()
        return { status: 'added', file }
      } catch (error) {
        const reason = error instanceof DOMException && error.name === 'QuotaExceededError' ? 'This device is out of storage space.' : 'Something stopped it from being saved on this device.'
        return { status: 'failed', message: `${cleanFileName(source.name, 'That file')} could not be saved. ${reason}` }
      }
    })
  }

  /** Changes act on whatever is stored now, so two quick edits never undo each other. */
  private update(id: string, change: (f: LibraryFile) => LibraryFile): Promise<LibraryFile | null> {
    return this.enqueue(async () => {
      const written = await modifyRecord<LibraryFile>(this.requireDb(), 'files', id, (current) =>
        current ? { ...change(current), id: current.id, version: current.version + 1, updated_at: now() } : null,
      )
      if (written) this.wrote(written)
      return written
    })
  }

  edit = (id: string, patch: FilePatch) =>
    this.update(id, (f) => ({
      ...f,
      ...(patch.name === undefined ? {} : { name: cleanFileName(patch.name, f.name) }),
      ...(patch.tags === undefined ? {} : { tags: cleanTags(patch.tags) }),
      ...(patch.starred === undefined ? {} : { starred: patch.starred }),
      ...(patch.note_id === undefined ? {} : { note_id: patch.note_id }),
    }))
  rename = (id: string, name: string) => this.edit(id, { name })
  setStarred = (id: string, starred: boolean) => this.edit(id, { starred })
  attachTo = (id: string, noteId: string | null) => this.edit(id, { note_id: noteId })
  /** Never hard deleted, so the deletion can reach other devices. The file is simply hidden. */
  remove = (id: string) => this.update(id, (f) => ({ ...f, deleted_at: now() }))
  restore = (id: string) => this.update(id, (f) => ({ ...f, deleted_at: null }))

  /**
   * The bytes of a file. They come from this device when it has them, and are fetched from the cloud (and kept)
   * when it does not. Returns null when they are not on this device and cannot be fetched right now.
   */
  async getBytes(id: string): Promise<{ bytes: ArrayBuffer; type: string } | null> {
    const db = this.requireDb()
    const local = await getRecord<FileBlob>(db, 'file_blobs', id)
    if (local) return { bytes: local.bytes, type: local.type }
    if (!this.download) return null
    try {
      return await this.download(id)
    } catch {
      return null
    }
  }

  /** True when the bytes are already on this device, so opening needs no network and no data. */
  async hasLocal(id: string): Promise<boolean> {
    const db = this.requireDb()
    return new Promise<boolean>((resolve, reject) => {
      const request = db.transaction('file_blobs', 'readonly').objectStore('file_blobs').count(IDBKeyRange.only(id))
      request.onsuccess = () => resolve(request.result > 0)
      request.onerror = () => reject(request.error)
    })
  }

  /**
   * Makes a blob URL for showing or saving a file. Call `revoke` when finished with it. Only known safe types keep
   * their type: anything else is handed over as plain bytes, so a blob URL can never be rendered as a page.
   */
  async open(id: string): Promise<{ url: string; type: string; inline: boolean; revoke: () => void } | null> {
    const got = await this.getBytes(id)
    if (!got) return null
    const inline = INLINE_TYPES.has(got.type)
    const type = inline ? got.type : 'application/octet-stream'
    const url = URL.createObjectURL(new Blob([got.bytes], { type }))
    return { url, type, inline, revoke: () => URL.revokeObjectURL(url) }
  }

  exportData() {
    return this.snapshot.files.filter(isLive).map(({ synced_fields: _s, ...rest }) => rest)
  }

  /** Used when the cloud has the bytes: keeps a copy that never needs uploading. */
  async keepDownloaded(id: string, bytes: ArrayBuffer, type: string) {
    const blob: FileBlob = { id, owner_id: this.uid, bytes, type, uploaded: true }
    await putRecord(this.requireDb(), 'file_blobs', blob, { track: false })
  }
}
