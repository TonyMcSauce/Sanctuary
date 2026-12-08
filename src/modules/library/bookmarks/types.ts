import type { BookmarkFields, BookmarkWire } from '@/services/sync/protocol'

export interface Bookmark extends BookmarkWire {
  owner_id: string
  /** The field values the cloud last confirmed. Only fields that differ from this are uploaded. Local only. */
  synced_fields?: BookmarkFields
}
