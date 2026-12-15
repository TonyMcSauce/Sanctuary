import { AnimatePresence } from 'framer-motion'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useBookmarks } from '@/modules/notes/NotesProvider'
import { Button, Card, CardHeader, EmptyState, cn } from '@/ui'
import { LibraryIcon, SearchIcon } from '@/ui/icons'
import { BookmarkRow } from './BookmarkRow'
import { EditSheet } from './EditSheet'
import { filterBookmarks, isLive, tagCounts } from './model'

type Notice = { ok: boolean; text: string; undoId?: string }

/** The live part of the Library: paste a link, find it again later. Everything works offline and syncs like notes. */
export function BookmarksSection() {
  const { bookmarks, store, ready, error } = useBookmarks()
  const [url, setUrl] = useState('')
  const [more, setMore] = useState(false)
  const [note, setNote] = useState('')
  const [tagText, setTagText] = useState('')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [query, setQuery] = useState('')
  const [tag, setTag] = useState<string | null>(null)
  const [starredOnly, setStarredOnly] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [freshId, setFreshId] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!freshId) return
    const t = window.setTimeout(() => setFreshId(null), 2200)
    return () => window.clearTimeout(t)
  }, [freshId])

  const live = bookmarks.filter(isLive)
  const tags = tagCounts(bookmarks)
  // A tag that no longer exists (its last bookmark was deleted) must not leave the list empty with no way out.
  const activeTag = tag && tags.some((t) => t.tag === tag) ? tag : null
  const shown = filterBookmarks(bookmarks, { query, tag: activeTag, starredOnly })
  const editing = editingId ? bookmarks.find((b) => b.id === editingId && isLive(b)) ?? null : null
  const filtering = !!query.trim() || !!activeTag || starredOnly

  const add = async (e: FormEvent) => {
    e.preventDefault()
    if (!url.trim()) return
    const res = await store.add({ url, note, tags: tagText.split(',') })
    if (res.status === 'invalid') {
      setNotice({ ok: false, text: 'That does not look like a web address. Try something like example.com/page.' })
      return
    }
    setUrl('')
    setNote('')
    setTagText('')
    setMore(false)
    if (res.status === 'existing') {
      setNotice({ ok: true, text: 'That link is already saved, so nothing was added.' })
      setFreshId(res.bookmark.id)
      return
    }
    setNotice(null)
    setFreshId(res.bookmark.id)
    setQuery('')
    setTag(null)
    setStarredOnly(false)
    input.current?.focus()
  }

  const remove = async (id: string) => {
    setEditingId(null)
    await store.remove(id)
    setNotice({ ok: true, text: 'Bookmark deleted.', undoId: id })
  }

  return (
    <Card>
      <CardHeader icon={<LibraryIcon size={18} />} title="Bookmarks" />
      <form onSubmit={add}>
        <div className="flex gap-2">
          <input
            ref={input}
            value={url}
            onChange={(e) => {
              setUrl(e.target.value)
              if (notice && !notice.undoId) setNotice(null)
            }}
            placeholder="Paste a link"
            aria-label="Link to save"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            className="field-input h-12 min-w-0 flex-1 rounded-full px-5 text-[1rem] outline-none"
          />
          <Button type="submit" size="lg" disabled={!url.trim()} why="Paste a link first">
            Save
          </Button>
        </div>
        <button type="button" onClick={() => setMore((v) => !v)} aria-expanded={more} className="mt-2 text-[0.82rem] font-medium text-ink-3 hover:text-ink">
          {more ? 'Hide note and tags' : 'Add a note and tags'}
        </button>
        {more && (
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why are you saving it?" aria-label="Note" maxLength={2000} className="field-input h-11 rounded-full px-4 text-[0.92rem] outline-none" />
            <input value={tagText} onChange={(e) => setTagText(e.target.value)} placeholder="Tags, separated by commas" aria-label="Tags" className="field-input h-11 rounded-full px-4 text-[0.92rem] outline-none" />
          </div>
        )}
      </form>

      <div role="status" className="min-h-0">
        {notice && (
          <p className={cn('mt-3 flex flex-wrap items-center gap-x-3 text-[0.86rem]', notice.ok ? 'text-ink-2' : 'text-danger')}>
            {notice.text}
            {notice.undoId && (
              <button
                className="font-medium text-accent hover:underline"
                onClick={async () => {
                  await store.restore(notice.undoId!)
                  setFreshId(notice.undoId!)
                  setNotice(null)
                }}
              >
                Undo
              </button>
            )}
          </p>
        )}
      </div>

      {error && <p role="alert" className="mt-3 text-[0.88rem] text-danger">{error}</p>}

      {live.length > 0 && (
        <div className="mt-5 flex flex-col gap-3 border-t border-[var(--line)] pt-4">
          <div className="flex items-center gap-2">
            <label className="field-input flex h-10 min-w-0 flex-1 items-center gap-2 rounded-full px-4 text-ink-3">
              <SearchIcon size={16} />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search bookmarks" aria-label="Search bookmarks" className="h-full min-w-0 flex-1 bg-transparent text-[0.92rem] text-ink outline-none placeholder:text-ink-3" />
            </label>
            <button
              onClick={() => setStarredOnly((v) => !v)}
              aria-pressed={starredOnly}
              className={cn('h-10 pointer-coarse:h-11 shrink-0 rounded-full px-4 text-[0.86rem] font-medium transition-colors', starredOnly ? 'bg-accent text-accent-fg' : 'bg-[var(--line)] text-ink-2 hover:text-ink')}
            >
              Starred
            </button>
          </div>
          {(tags.length > 0 || filtering) && (
            <ul className="flex flex-wrap items-center gap-1.5" aria-label="Filter by tag">
              {tags.map((t) => (
                <li key={t.tag}>
                  <button
                    onClick={() => setTag(activeTag === t.tag ? null : t.tag)}
                    aria-pressed={activeTag === t.tag}
                    className={cn('rounded-full px-3 py-1 text-[0.8rem] font-medium transition-colors pointer-coarse:py-2.5', activeTag === t.tag ? 'bg-accent text-accent-fg' : 'bg-[var(--line)] text-ink-2 hover:text-ink')}
                  >
                    #{t.tag} <span className="opacity-70">{t.count}</span>
                  </button>
                </li>
              ))}
              {filtering && (
                <li>
                  <button
                    onClick={() => {
                      setQuery('')
                      setTag(null)
                      setStarredOnly(false)
                    }}
                    className="px-2 py-1 text-[0.82rem] font-medium text-accent hover:underline pointer-coarse:py-2.5"
                  >
                    Clear all
                  </button>
                </li>
              )}
            </ul>
          )}
        </div>
      )}

      <div className="mt-3">
        {!ready ? (
          <div className="skeleton h-16 rounded-2xl" />
        ) : live.length === 0 ? (
          <EmptyState compact icon={<LibraryIcon />} title="Nothing saved yet" body="Paste a link above to keep it close. It is saved on this device straight away, even offline." />
        ) : shown.length === 0 ? (
          <EmptyState
            compact
            icon={<SearchIcon />}
            title="No bookmarks match"
            body={filtering ? 'Try a different word, or clear the filters.' : 'Nothing to show.'}
            action={filtering ? <Button size="sm" variant="glass" onClick={() => { setQuery(''); setTag(null); setStarredOnly(false) }}>Clear all</Button> : undefined}
          />
        ) : (
          <ul>
            <AnimatePresence initial={false}>
              {shown.map((b) => (
                <BookmarkRow
                  key={b.id}
                  bookmark={b}
                  fresh={b.id === freshId}
                  activeTag={activeTag}
                  onStar={() => void store.setStarred(b.id, !b.starred)}
                  onEdit={() => setEditingId(b.id)}
                  onTag={(t) => setTag(activeTag === t ? null : t)}
                />
              ))}
            </AnimatePresence>
          </ul>
        )}
      </div>

      <EditSheet
        bookmark={editing}
        onClose={() => setEditingId(null)}
        onSave={(patch) => {
          if (editing) void store.edit(editing.id, patch)
          setEditingId(null)
        }}
        onDelete={() => editing && void remove(editing.id)}
      />
    </Card>
  )
}
