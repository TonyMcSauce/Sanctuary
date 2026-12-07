import { formatShort } from '@/lib/dates'
import type { DocJSON, Folder, Note, NotesFilter } from './types'

/** Pull plain text out of a Tiptap document. */
export function extractPlainText(doc: DocJSON | null | undefined): string {
  if (!doc) return ''
  const parts: string[] = []
  const walk = (node: DocJSON, isBlock: boolean) => {
    if (typeof node.text === 'string') parts.push(node.text)
    node.content?.forEach((child) => walk(child, true))
    if (isBlock && node.type !== 'doc' && node.type !== 'text') parts.push('\n')
  }
  walk(doc, false)
  return parts.join('').replace(/\n{2,}/g, '\n').trim()
}

export const isBlank = (note: Pick<Note, 'title' | 'plain_text'>) => !note.title.trim() && !note.plain_text.trim()

export const displayTitle = (note: Pick<Note, 'title' | 'plain_text'> & Partial<Pick<Note, 'kind' | 'entry_date'>>) =>
  note.title.trim() ||
  (note.kind === 'journal' && note.entry_date ? `Journal, ${formatShort(note.entry_date)}` : '') ||
  note.plain_text.split('\n')[0]?.slice(0, 80).trim() ||
  'Untitled'

export const preview = (note: Pick<Note, 'plain_text'>, length = 140) => {
  const text = note.plain_text.replace(/\s+/g, ' ').trim()
  return text.length > length ? `${text.slice(0, length).trimEnd()}…` : text
}

export function normaliseTag(raw: string): string {
  return raw.trim().replace(/^#+/, '').toLowerCase().replace(/\s+/g, '-').slice(0, 32)
}

const tokens = (query: string) => query.toLowerCase().split(/\s+/).filter(Boolean)

/** Every token must appear somewhere in the title, body or tags. */
export function matchesQuery(note: Note, query: string): boolean {
  const t = tokens(query)
  if (!t.length) return true
  const haystack = `${note.title}\n${note.plain_text}\n${note.tags.join(' ')}`.toLowerCase()
  return t.every((token) => haystack.includes(token))
}

/** Pinned first, then most recently edited. */
export const compareNotes = (a: Note, b: Note) =>
  Number(b.pinned) - Number(a.pinned) || b.updated_at.localeCompare(a.updated_at)

export function filterNotes(notes: Note[], folders: Folder[], f: NotesFilter): Note[] {
  const activeFolderIds = f.folderId ? new Set([f.folderId, ...descendantIds(folders, f.folderId)]) : null
  return notes
    .filter((n) => (f.view === 'trash' ? !!n.deleted_at : !n.deleted_at))
    .filter((n) => (f.view === 'favourites' ? n.favourite : true))
    .filter((n) => (activeFolderIds ? !!n.folder_id && activeFolderIds.has(n.folder_id) : true))
    .filter((n) => (f.tag ? n.tags.includes(f.tag) : true))
    .filter((n) => matchesQuery(n, f.query))
    .sort(f.view === 'trash' ? (a, b) => (b.deleted_at ?? '').localeCompare(a.deleted_at ?? '') : compareNotes)
}

export function allTags(notes: Note[]): { tag: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const n of notes) if (!n.deleted_at) for (const t of n.tags) counts.set(t, (counts.get(t) ?? 0) + 1)
  return [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => a.tag.localeCompare(b.tag))
}

export const liveFolders = (folders: Folder[]) => folders.filter((f) => !f.deleted_at)

export function childrenOf(folders: Folder[], parentId: string | null): Folder[] {
  return liveFolders(folders)
    .filter((f) => f.parent_id === parentId)
    .sort((a, b) => a.name.localeCompare(b.name))
}

export function descendantIds(folders: Folder[], id: string): string[] {
  const out: string[] = []
  const stack = [id]
  while (stack.length) {
    const current = stack.pop()!
    for (const f of liveFolders(folders)) {
      if (f.parent_id === current && !out.includes(f.id)) {
        out.push(f.id)
        stack.push(f.id)
      }
    }
  }
  return out
}

/** A folder may not move into itself or anything beneath it. */
export function canMoveFolder(folders: Folder[], id: string, newParentId: string | null): boolean {
  if (newParentId === null) return true
  if (newParentId === id) return false
  return !descendantIds(folders, id).includes(newParentId)
}

export function folderPath(folders: Folder[], id: string | null): Folder[] {
  const path: Folder[] = []
  const seen = new Set<string>()
  let current = id ? folders.find((f) => f.id === id) : undefined
  while (current && !seen.has(current.id)) {
    seen.add(current.id)
    path.unshift(current)
    current = current.parent_id ? folders.find((f) => f.id === current!.parent_id) : undefined
  }
  return path
}
