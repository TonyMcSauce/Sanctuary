import { hostOf } from '@/services/sync/bookmarkUrl'
import type { Bookmark } from './types'

export const isLive = (b: { deleted_at: string | null }) => !b.deleted_at

/** A readable default title: the site name, for example "example.com". */
export const defaultTitle = (url: string) => hostOf(url)

export const displayTitle = (b: Bookmark) => b.title.trim() || hostOf(b.url)

/** Tags are lower case, trimmed, without a leading #, no repeats, and never empty. */
export function cleanTags(tags: string[]): string[] {
  const out: string[] = []
  for (const raw of tags) {
    const tag = raw.trim().replace(/^#+/, '').toLowerCase().slice(0, 64)
    if (tag && !out.includes(tag)) out.push(tag)
  }
  return out.slice(0, 20)
}

export interface BookmarkFilter {
  query?: string
  tag?: string | null
  starredOnly?: boolean
}

/** Live bookmarks, starred first then newest first, narrowed by search, tag and star. */
export function filterBookmarks(list: Bookmark[], filter: BookmarkFilter = {}): Bookmark[] {
  const q = (filter.query ?? '').trim().toLowerCase()
  return list
    .filter(isLive)
    .filter((b) => !filter.starredOnly || b.starred)
    .filter((b) => !filter.tag || b.tags.includes(filter.tag))
    .filter((b) => !q || [b.title, b.note, b.url, ...b.tags].some((s) => s.toLowerCase().includes(q)))
    .sort((a, b) => Number(b.starred) - Number(a.starred) || b.created_at.localeCompare(a.created_at))
}

/** Every tag in use on live bookmarks, most used first. */
export function tagCounts(list: { tags: string[]; deleted_at: string | null }[]): { tag: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const b of list.filter(isLive)) for (const t of b.tags) counts.set(t, (counts.get(t) ?? 0) + 1)
  return [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
}
