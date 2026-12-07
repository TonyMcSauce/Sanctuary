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
}

export interface FolderWire {
  id: string
  version: number
  created_at: string
  updated_at: string
  deleted_at: string | null
  name: string
  parent_id: string | null
}

export type WithSeq<T> = T & { seq: number }

export interface PushRequest {
  /** `base_rev` is the content revision the cloud last confirmed for this note on this device. */
  notes: { record: NoteWire; base_rev: number }[]
  folders: { record: FolderWire }[]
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
}

export interface PullResponse {
  notes: WithSeq<NoteWire>[]
  folders: WithSeq<FolderWire>[]
  /** Pass this as `since` next time. */
  cursor: number
  more: boolean
}

export const MAX_PUSH_ITEMS = 50
export const MAX_CONTENT_BYTES = 900_000
