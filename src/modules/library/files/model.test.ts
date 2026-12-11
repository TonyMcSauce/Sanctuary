import { describe, expect, it } from 'vitest'
import { attachable, attachedTo, noteInfo, cleanFileName, cleanType, filterFiles, formatSize, kindOf } from './model'
import type { LibraryFile } from './types'

const f = (over: Partial<LibraryFile> & { id: string }): LibraryFile => ({
  owner_id: 'u', version: 1, created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z', deleted_at: null,
  name: 'a.png', content_type: 'image/png', size: 10, note_id: null, tags: [], starred: false, ...over,
})

describe('cleanFileName', () => {
  it('drops folders, control characters and spaces around the name', () => {
    expect(cleanFileName('C:\\Users\\me\\Lease.pdf')).toBe('Lease.pdf')
    expect(cleanFileName('../../etc/passwd')).toBe('passwd')
    expect(cleanFileName('  bad\u0000name.txt ')).toBe('badname.txt')
  })
  it('falls back when nothing is left', () => {
    expect(cleanFileName('')).toBe('File')
    expect(cleanFileName('///')).toBe('File')
    expect(cleanFileName(undefined, 'Voice note')).toBe('Voice note')
  })
  it('shortens a long name but keeps the ending', () => {
    const out = cleanFileName(`${'x'.repeat(400)}.pdf`)
    expect(out).toHaveLength(255)
    expect(out.endsWith('.pdf')).toBe(true)
  })
})

describe('types and sizes', () => {
  it('accepts a real type and turns odd ones into a plain download', () => {
    expect(cleanType('IMAGE/PNG; charset=x')).toBe('image/png')
    expect(cleanType('')).toBe('application/octet-stream')
    expect(cleanType('not a type')).toBe('application/octet-stream')
  })
  it('sorts files into kinds', () => {
    expect(['image/webp', 'application/pdf', 'audio/mp4', 'video/mp4', 'text/plain'].map(kindOf)).toEqual(['image', 'pdf', 'audio', 'video', 'other'])
  })
  it('writes sizes people can read', () => {
    expect([1, 12, 340 * 1024, 2.4 * 1024 * 1024, 25 * 1024 * 1024].map(formatSize)).toEqual(['1 byte', '12 bytes', '340 KB', '2.4 MB', '25 MB'])
  })
})

describe('filterFiles', () => {
  const list = [
    f({ id: '1', name: 'Lease.pdf', content_type: 'application/pdf', created_at: '2026-01-02T00:00:00.000Z' }),
    f({ id: '2', name: 'Beach.png', tags: ['holiday'], starred: true, created_at: '2026-01-01T00:00:00.000Z' }),
    f({ id: '3', name: 'Gone.png', deleted_at: '2026-02-01T00:00:00.000Z' }),
    f({ id: '4', name: 'Attached.png', note_id: 'note-1', created_at: '2026-01-03T00:00:00.000Z' }),
  ]
  it('hides deleted files and puts starred first, then newest', () => {
    expect(filterFiles(list).map((x) => x.id)).toEqual(['2', '4', '1'])
  })
  it('narrows by search, kind and attached note', () => {
    expect(filterFiles(list, { query: 'holiday' }).map((x) => x.id)).toEqual(['2'])
    expect(filterFiles(list, { kind: 'pdf' }).map((x) => x.id)).toEqual(['1'])
    expect(filterFiles(list, { noteId: 'note-1' }).map((x) => x.id)).toEqual(['4'])
    expect(filterFiles(list, { starredOnly: true }).map((x) => x.id)).toEqual(['2'])
  })
})

describe('attachments', () => {
  const list = [
    f({ id: '1', name: 'Receipt.pdf', note_id: 'n1', created_at: '2026-01-01T00:00:00.000Z' }),
    f({ id: '2', name: 'Photo.png', note_id: 'n1', created_at: '2026-01-02T00:00:00.000Z' }),
    f({ id: '3', name: 'Other note.png', note_id: 'n2' }),
    f({ id: '4', name: 'Loose.png', tags: ['invoice'] }),
    f({ id: '5', name: 'Removed.png', note_id: 'n1', deleted_at: '2026-02-01T00:00:00.000Z' }),
  ]
  it('lists what is attached to a note, newest first, without deleted files', () => {
    expect(attachedTo(list, 'n1').map((x) => x.id)).toEqual(['2', '1'])
  })
  it('offers everything not already on the note, including files on other notes, and can search', () => {
    expect(attachable(list, 'n1').map((x) => x.id).sort()).toEqual(['3', '4'])
    expect(attachable(list, 'n1', 'invoice').map((x) => x.id)).toEqual(['4'])
  })
  it('describes where a file is attached, even when that note is gone', () => {
    expect(noteInfo([{ id: 'n1', title: 'Trip plan' }], 'n1')).toEqual({ label: 'Trip plan', href: '/notes/n1' })
    expect(noteInfo([{ id: 'n1', title: '  ' }], 'n1')?.label).toBe('Untitled note')
    expect(noteInfo([], 'n9')).toEqual({ label: 'a note that is no longer here', href: null })
    expect(noteInfo([], null)).toBeNull()
  })
})
