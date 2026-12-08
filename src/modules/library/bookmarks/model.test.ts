import { describe, expect, it } from 'vitest'
import { cleanTags, displayTitle, filterBookmarks, tagCounts } from './model'
import type { Bookmark } from './types'

const b = (over: Partial<Bookmark> & { id: string }): Bookmark => ({
  owner_id: 'u', version: 1, created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z', deleted_at: null,
  url: 'https://example.com/', title: 'Example', note: '', tags: [], starred: false, ...over,
})

describe('bookmark model', () => {
  const list = [
    b({ id: '1', title: 'Cooking basics', url: 'https://food.test/', tags: ['recipes'], created_at: '2026-01-01T00:00:00.000Z' }),
    b({ id: '2', title: 'Rust book', url: 'https://doc.rust-lang.org/', tags: ['code', 'reading'], note: 'for the weekend', created_at: '2026-02-01T00:00:00.000Z' }),
    b({ id: '3', title: 'Old news', url: 'https://news.test/', starred: true, created_at: '2025-01-01T00:00:00.000Z' }),
    b({ id: '4', title: 'Deleted one', deleted_at: '2026-03-01T00:00:00.000Z' }),
  ]

  it('hides deleted ones, puts starred first, then newest', () => {
    expect(filterBookmarks(list).map((x) => x.id)).toEqual(['3', '2', '1'])
  })

  it('searches title, note, address and tags', () => {
    expect(filterBookmarks(list, { query: 'weekend' }).map((x) => x.id)).toEqual(['2'])
    expect(filterBookmarks(list, { query: 'RUST-LANG' }).map((x) => x.id)).toEqual(['2'])
    expect(filterBookmarks(list, { query: 'recipes' }).map((x) => x.id)).toEqual(['1'])
    expect(filterBookmarks(list, { query: 'nothing here' })).toEqual([])
  })

  it('filters by tag and by star', () => {
    expect(filterBookmarks(list, { tag: 'code' }).map((x) => x.id)).toEqual(['2'])
    expect(filterBookmarks(list, { starredOnly: true }).map((x) => x.id)).toEqual(['3'])
  })

  it('counts tags on live bookmarks only', () => {
    expect(tagCounts([...list, b({ id: '5', tags: ['code'], deleted_at: 'x' })])).toEqual([
      { tag: 'code', count: 1 }, { tag: 'reading', count: 1 }, { tag: 'recipes', count: 1 },
    ])
  })

  it('tidies tags', () => {
    expect(cleanTags(['  #Recipes ', 'recipes', '', '##', 'Code'])).toEqual(['recipes', 'code'])
    expect(cleanTags(Array.from({ length: 40 }, (_, i) => `t${i}`))).toHaveLength(20)
  })

  it('falls back to the host when the title is empty', () => {
    expect(displayTitle(b({ id: 'x', title: '  ', url: 'https://www.example.org/p' }))).toBe('example.org')
  })
})
