import { describe, expect, it } from 'vitest'
import { allTags, canMoveFolder, descendantIds, displayTitle, extractPlainText, filterNotes, normaliseTag } from './model'
import { emptyFilter, type Folder, type Note } from './types'

const base = { owner_id: 'u', version: 1, created_at: '2026-01-01T00:00:00.000Z', deleted_at: null }
const note = (o: Partial<Note> & { id: string }): Note => ({
  ...base, updated_at: '2026-01-01T00:00:00.000Z', title: '', content: null, plain_text: '',
  folder_id: null, tags: [], favourite: false, pinned: false, content_rev: 1, purged_at: null, synced_rev: 0, edit_id: 'e', kind: 'note', entry_date: null, mood: null, ...o,
})
const folder = (id: string, parent_id: string | null, name = id): Folder => ({ ...base, updated_at: base.created_at, id, name, parent_id })

describe('extractPlainText', () => {
  it('flattens nested content', () => {
    const doc = { type: 'doc', content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Hello' }] },
      { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'World' }] }] }] },
    ] }
    expect(extractPlainText(doc)).toContain('Hello')
    expect(extractPlainText(doc)).toContain('World')
    expect(extractPlainText(null)).toBe('')
  })
})

describe('titles and tags', () => {
  it('falls back to body then Untitled', () => {
    expect(displayTitle(note({ id: '1', plain_text: 'First line\nsecond' }))).toBe('First line')
    expect(displayTitle(note({ id: '2' }))).toBe('Untitled')
  })
  it('normalises tags', () => expect(normaliseTag('  #Deep Work ')).toBe('deep-work'))
})

describe('filterNotes', () => {
  const folders = [folder('a', null), folder('b', 'a')]
  const notes = [
    note({ id: '1', title: 'Old', updated_at: '2026-01-01T00:00:00.000Z' }),
    note({ id: '2', title: 'New', updated_at: '2026-03-01T00:00:00.000Z', tags: ['x'] }),
    note({ id: '3', title: 'Pinned old', pinned: true, favourite: true, folder_id: 'b' }),
    note({ id: '4', title: 'Gone', deleted_at: '2026-02-01T00:00:00.000Z' }),
  ]
  it('sorts pinned first then newest, hides trash', () => {
    expect(filterNotes(notes, folders, emptyFilter).map((n) => n.id)).toEqual(['3', '2', '1'])
  })
  it('shows only trash in trash view', () => {
    expect(filterNotes(notes, folders, { ...emptyFilter, view: 'trash' }).map((n) => n.id)).toEqual(['4'])
  })
  it('folder filter includes subfolders', () => {
    expect(filterNotes(notes, folders, { ...emptyFilter, folderId: 'a' }).map((n) => n.id)).toEqual(['3'])
  })
  it('search needs every word, across title and tags', () => {
    expect(filterNotes(notes, folders, { ...emptyFilter, query: 'new x' }).map((n) => n.id)).toEqual(['2'])
    expect(filterNotes(notes, folders, { ...emptyFilter, query: 'new nope' })).toEqual([])
  })
  it('favourites and tag filters', () => {
    expect(filterNotes(notes, folders, { ...emptyFilter, view: 'favourites' }).map((n) => n.id)).toEqual(['3'])
    expect(filterNotes(notes, folders, { ...emptyFilter, tag: 'x' }).map((n) => n.id)).toEqual(['2'])
    expect(allTags(notes)).toEqual([{ tag: 'x', count: 1 }])
  })
})

describe('folder moves', () => {
  const folders = [folder('a', null), folder('b', 'a'), folder('c', 'b'), folder('d', null)]
  it('lists descendants', () => expect(descendantIds(folders, 'a').sort()).toEqual(['b', 'c']))
  it('rejects moving into itself or a child', () => {
    expect(canMoveFolder(folders, 'a', 'a')).toBe(false)
    expect(canMoveFolder(folders, 'a', 'c')).toBe(false)
  })
  it('allows valid moves', () => {
    expect(canMoveFolder(folders, 'c', 'd')).toBe(true)
    expect(canMoveFolder(folders, 'c', null)).toBe(true)
  })
})
