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
