import type { VaultKeyRecord } from '../crypto/types'
/** The wire format shared by the app and the sync Worker. Types only, no code. */

export interface DocJSONWire {
  type: string
  content?: DocJSONWire[]
  [key: string]: unknown
}

export interface NoteWire {
  id: string
  version: number
  content_rev: number
  created_at: string
  updated_at: string
  deleted_at: string | null
  purged_at: string | null
  title: string
  content: DocJSONWire | null
  plain_text: string
  folder_id: string | null
  tags: string[]
  favourite: boolean
  pinned: boolean
  /** Journal entries are notes with kind 'journal'. Set once when created, never changed. */
  kind: 'note' | 'journal'
  /** Local calendar date YYYY-MM-DD, journal entries only. */
  entry_date: string | null
  mood: string | null
}

/** The note fields that are about organising rather than writing. Synced field by field. */
export interface NoteMeta {
  deleted_at: string | null
  purged_at: string | null
  folder_id: string | null
  tags: string[]
  favourite: boolean
  pinned: boolean
  entry_date: string | null
  mood: string | null
}
export const META_KEYS = ['deleted_at', 'purged_at', 'folder_id', 'tags', 'favourite', 'pinned', 'entry_date', 'mood'] as const satisfies readonly (keyof NoteMeta)[]

export interface FolderWire {
  id: string
  version: number
  created_at: string
  updated_at: string
  deleted_at: string | null
  name: string
  parent_id: string | null
}

export interface SubtaskWire {
  id: string
  title: string
  done: boolean
}

/** Everything about a task except its bookkeeping. Synced field by field. */
export interface TaskFields {
  title: string
  details: string
  /** Local calendar date YYYY-MM-DD. */
  due_date: string | null
  /** Local time HH:MM. */
  due_time: string | null
  /** 0 none, 1 low, 2 medium, 3 high. */
  priority: number
  completed_at: string | null
  /** Kept whole. Two devices editing the subtask list at once: the later upload wins. */
  subtasks: SubtaskWire[]
  tags: string[]
  deleted_at: string | null
}
export const TASK_FIELD_KEYS = ['title', 'details', 'due_date', 'due_time', 'priority', 'completed_at', 'subtasks', 'tags', 'deleted_at'] as const satisfies readonly (keyof TaskFields)[]

/** A saved link. Everything except its bookkeeping is a field, and fields sync one by one like a task's. */
export interface BookmarkFields {
  /** Always a plain http or https address, checked on the device and again by the Worker. */
  url: string
  title: string
  /** Why it was saved. Optional, may be empty. */
  note: string
  tags: string[]
  starred: boolean
  deleted_at: string | null
}
export const BOOKMARK_FIELD_KEYS = ['url', 'title', 'note', 'tags', 'starred', 'deleted_at'] as const satisfies readonly (keyof BookmarkFields)[]
export const MAX_BOOKMARK_TITLE = 300
export const MAX_BOOKMARK_NOTE = 2000
export const MAX_BOOKMARK_TAGS = 20

export interface BookmarkWire extends BookmarkFields {
  id: string
  version: number
  created_at: string
  updated_at: string
}

/** Details about one file in the Library. The bytes travel separately (see worker/files.ts). */
export interface FileFields {
  name: string
  /** What the browser said it was when added. Fixed once the file exists. */
  content_type: string
  /** Size in bytes. Fixed once the file exists. */
  size: number
  /** The note this file is attached to, if any. */
  note_id: string | null
  tags: string[]
  starred: boolean
  deleted_at: string | null
}
export const FILE_FIELD_KEYS = ['name', 'content_type', 'size', 'note_id', 'tags', 'starred', 'deleted_at'] as const satisfies readonly (keyof FileFields)[]
export const MAX_FILE_NAME = 255
export const MAX_FILE_TAGS = 20
/** The biggest single file. Also enforced by the Worker, and checked on the device before anything is stored. */
export const MAX_FILE_BYTES = 25 * 1024 * 1024

export interface FileWire extends FileFields {
  id: string
  version: number
  created_at: string
  updated_at: string
}

export interface TaskWire extends TaskFields {
  id: string
  version: number
  created_at: string
  updated_at: string
}

/** A vault item as the server sees it: opaque ciphertext plus the few fields needed to sync it. */
export interface VaultItemWire {
  id: string
  /** Which vault key encrypted it. The server refuses items for any other key. */
  key_id: string
  kind: 'note'
  /** Increases by one per accepted change. The server's own count. */
  version: number
  created_at: string
  updated_at: string
  deleted_at: string | null
  iv: string
  ct: string
}

export type WithSeq<T> = T & { seq: number }

export interface PushRequest {
  /** `base_rev` is the content revision the cloud last confirmed for this note on this device. */
  /** `meta` holds only the organising fields this device changed, so it never overwrites another device's changes to the others. */
  notes: { record: NoteWire; base_rev: number; meta: Partial<NoteMeta> }[]
  folders: { record: FolderWire }[]
  /** `fields` holds only the fields this device changed since the cloud last confirmed the task. */
  tasks?: { record: TaskWire; fields: Partial<TaskFields> }[]
  /** Same idea as tasks: only the fields this device changed. */
  bookmarks?: { record: BookmarkWire; fields: Partial<BookmarkFields> }[]
  /** Same idea again: only the fields this device changed. */
  files?: { record: FileWire; fields: Partial<FileFields> }[]
  /** `base_version` is the server version this device last saw, or 0 for a new item. */
  vault_items?: { record: VaultItemWire; base_version: number }[]
}

export type PushStatus = 'ok' | 'conflict' | 'rejected'

export interface PushResult<T> {
  id: string
  status: PushStatus
  record?: WithSeq<T>
  reason?: string
}

export interface PushResponse {
  notes: PushResult<NoteWire>[]
  folders: PushResult<FolderWire>[]
  tasks: PushResult<TaskWire>[]
  bookmarks: PushResult<BookmarkWire>[]
  files?: PushResult<FileWire>[]
  vault_items: PushResult<VaultItemWire>[]
}

export interface PullResponse {
  notes: WithSeq<NoteWire>[]
  folders: WithSeq<FolderWire>[]
  tasks: WithSeq<TaskWire>[]
  bookmarks: WithSeq<BookmarkWire>[]
  files?: WithSeq<FileWire>[]
  vault_items: WithSeq<VaultItemWire>[]
  /** The wrapped vault key, when it changed since `since`. */
  vault_key: WithSeq<{ record: VaultKeyRecord }> | null
  /** Pass this as `since` next time. */
  cursor: number
  more: boolean
}

export type VaultKeyRequest =
  | { op: 'create'; record: VaultKeyRecord }
  | { op: 'update'; record: VaultKeyRecord; base_version: number }
  /** Start over: needs the key id being replaced, and removes every item encrypted under it. */
  | { op: 'reset'; record: VaultKeyRecord; replaces_key_id: string }

export interface VaultKeyResponse {
  status: 'ok' | 'conflict'
  record: VaultKeyRecord | null
}

export const MAX_VAULT_PUSH_ITEMS = 20
export const MAX_VAULT_CT = 900_000
export const MAX_PUSH_ITEMS = 50
export const TASK_STORE = 'tasks'
export const MAX_CONTENT_BYTES = 900_000
