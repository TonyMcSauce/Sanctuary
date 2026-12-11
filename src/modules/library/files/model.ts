import { MAX_FILE_BYTES, MAX_FILE_NAME } from '@/services/sync/protocol'
import type { LibraryFile } from './types'

export const isLive = (f: LibraryFile) => !f.deleted_at

export const FALLBACK_TYPE = 'application/octet-stream'
const CONTENT_TYPE = /^[a-z0-9][a-z0-9!#$&^_.+-]{0,60}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,60}$/i

/** A type the server will accept. Anything odd becomes a plain download. */
export const cleanType = (type: string | undefined) => {
  const t = (type ?? '').split(';')[0].trim().toLowerCase()
  return CONTENT_TYPE.test(t) ? t : FALLBACK_TYPE
}

/**
 * A safe, readable name. Folders in the name are dropped (some browsers include them), control characters are
 * removed, and a name that is too long is shortened in the middle so the ending, such as ".pdf", survives.
 */
export function cleanFileName(raw: string | undefined, fallback = 'File'): string {
  const base = (raw ?? '').split(/[\\/]/).pop() ?? ''
  const name = base.replace(/[\u0000-\u001f]/g, '').trim()
  if (!name) return fallback
  if (name.length <= MAX_FILE_NAME) return name
  const dot = name.lastIndexOf('.')
  const ext = dot > 0 && name.length - dot <= 12 ? name.slice(dot) : ''
  return name.slice(0, MAX_FILE_NAME - ext.length) + ext
}

/**
 * Types that are safe to show in the page or open in a tab. This matches the Worker's list. Anything else is only ever
 * offered as a download, so a stored .html or .svg can never run script on Sanctuary's own address.
 */
export const INLINE_TYPES: ReadonlySet<string> = new Set([
  'image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif',
  'application/pdf',
  'audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/ogg', 'audio/wav', 'audio/webm',
  'video/mp4', 'video/webm', 'video/quicktime',
])

export type FileKind = 'image' | 'pdf' | 'audio' | 'video' | 'other'
export function kindOf(type: string): FileKind {
  if (type === 'application/pdf') return 'pdf'
  if (type.startsWith('image/')) return 'image'
  if (type.startsWith('audio/')) return 'audio'
  if (type.startsWith('video/')) return 'video'
  return 'other'
}

/** "2.4 MB", "340 KB", "12 bytes". */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} ${bytes === 1 ? 'byte' : 'bytes'}`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`
  const mb = kb / 1024
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`
}

export const KIND_LABELS: Record<FileKind, string> = { image: 'Images', pdf: 'PDFs', audio: 'Audio', video: 'Video', other: 'Other' }

/** Which kinds are in use on live files, so only filters that lead somewhere are offered. */
export function kindCounts(list: LibraryFile[]): { kind: FileKind; count: number }[] {
  const counts = new Map<FileKind, number>()
  for (const f of list.filter(isLive)) counts.set(kindOf(f.content_type), (counts.get(kindOf(f.content_type)) ?? 0) + 1)
  return (Object.keys(KIND_LABELS) as FileKind[]).filter((k) => counts.has(k)).map((kind) => ({ kind, count: counts.get(kind)! }))
}

export const MAX_FILE_LABEL = formatSize(MAX_FILE_BYTES)

export interface FileFilter {
  query?: string
  kind?: FileKind | null
  starredOnly?: boolean
  noteId?: string | null
}

/** Live files, starred first then newest first, narrowed by search, kind, star and attached note. */
export function filterFiles(list: LibraryFile[], filter: FileFilter = {}): LibraryFile[] {
  const q = (filter.query ?? '').trim().toLowerCase()
  return list
    .filter(isLive)
    .filter((f) => !filter.starredOnly || f.starred)
    .filter((f) => !filter.kind || kindOf(f.content_type) === filter.kind)
    .filter((f) => filter.noteId === undefined || f.note_id === filter.noteId)
    .filter((f) => !q || [f.name, ...f.tags].some((s) => s.toLowerCase().includes(q)))
    .sort((a, b) => Number(b.starred) - Number(a.starred) || b.created_at.localeCompare(a.created_at))
}

const newestFirst = (a: LibraryFile, b: LibraryFile) => b.created_at.localeCompare(a.created_at)

/** The live files attached to one note, newest first. */
export const attachedTo = (list: LibraryFile[], noteId: string): LibraryFile[] => list.filter((f) => isLive(f) && f.note_id === noteId).sort(newestFirst)

/** Live files that could be attached to this note: everything not already on it, narrowed by what was typed. */
export function attachable(list: LibraryFile[], noteId: string, query = ''): LibraryFile[] {
  const q = query.trim().toLowerCase()
  return list
    .filter((f) => isLive(f) && f.note_id !== noteId)
    .filter((f) => !q || [f.name, ...f.tags].some((s) => s.toLowerCase().includes(q)))
    .sort(newestFirst)
}

/** Says where a file is attached, in words. A note that has been deleted for good no longer has a page to open. */
export function noteInfo(notes: { id: string; title: string }[], noteId: string | null): { label: string; href: string | null } | null {
  if (!noteId) return null
  const note = notes.find((n) => n.id === noteId)
  if (!note) return { label: 'a note that is no longer here', href: null }
  return { label: note.title.trim() || 'Untitled note', href: `/notes/${noteId}` }
}
