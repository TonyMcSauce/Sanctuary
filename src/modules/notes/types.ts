import type { BaseRecord } from '@/services/db/types'

/** Tiptap / ProseMirror document JSON. Stored as-is; rendered only through the editor. */
export type DocJSON = { type: string; content?: DocJSON[]; [key: string]: unknown }

export interface Note extends BaseRecord {
  title: string
  content: DocJSON | null
  /** Plain text of the body, used for search and previews. Never rendered as HTML. */
  plain_text: string
  folder_id: string | null
  tags: string[]
  favourite: boolean
  pinned: boolean
  /** Counts content edits only. Favouriting, tagging or moving a note does not change it, so those never cause a save conflict. */
  content_rev: number
  /** Journal entries are notes with kind 'journal'. Set when created and never changed. */
  kind: 'note' | 'journal'
  /** Local calendar date (YYYY-MM-DD) a journal entry belongs to. */
  entry_date: string | null
  mood: string | null
  /** Local only, never sent to the cloud. Changes whenever the text changes on this device or arrives from the cloud, so an open editor can tell its copy is stale even when revision numbers happen to match. */
  edit_id: string
  /** Set when a note is deleted for good. The row stays (emptied) so the deletion can reach other devices. Never shown. */
  purged_at: string | null
  /** The content revision the cloud last confirmed for this note. 0 means it has never been uploaded. */
  synced_rev: number
}

export interface Folder extends BaseRecord {
  name: string
  parent_id: string | null
}

export type NotesView = 'all' | 'favourites' | 'trash'

export interface NotesFilter {
  view: NotesView
  folderId: string | null
  tag: string | null
  query: string
}

export const emptyFilter: NotesFilter = { view: 'all', folderId: null, tag: null, query: '' }
