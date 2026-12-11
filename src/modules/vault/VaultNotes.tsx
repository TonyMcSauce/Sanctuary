import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, cn } from '@/ui'
import { ChevronLeftIcon, PlusIcon, VaultIcon } from '@/ui/icons'
import { useVault } from '@/modules/notes/NotesProvider'

const when = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })

export function VaultNotes() {
  const { store, notes } = useVault()
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selectedRef = useRef<string | null>(null)
  selectedRef.current = selectedId

  // Leaving a note nobody typed into removes it, the same as in Notes.
  const select = (id: string | null) => {
    const previous = selectedRef.current
    if (previous && previous !== id) void store.discardIfBlank(previous)
    setSelectedId(id)
  }
  useEffect(() => () => { if (selectedRef.current) void store.discardIfBlank(selectedRef.current) }, [store])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? notes.filter((n) => `${n.title}\n${n.text}`.toLowerCase().includes(q)) : notes
  }, [notes, query])
  const selected = notes.find((n) => n.id === selectedId) ?? null

  const create = async () => select((await store.create()).id)

  return (
    <div className="grid gap-6 md:grid-cols-[20rem_minmax(0,1fr)]" onPointerDown={store.touch} onKeyDown={store.touch}>
      <section aria-label="Vault notes" className={cn('glass min-w-0 self-start rounded-3xl p-4', selected && 'max-md:hidden')}>
        <div className="flex gap-2">
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" aria-label="Search the vault" className="hairline h-11 min-w-0 flex-1 rounded-full px-4 outline-none" />
          <Button onClick={create} icon={<PlusIcon size={18} />}>New</Button>
        </div>
        {shown.length === 0 ? (
          <p className="mt-6 text-[0.92rem] text-ink-3">{notes.length === 0 ? 'Nothing here yet. Write the first private note.' : 'Nothing matches that search.'}</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-0.5">
            {shown.map((n) => (
              <li key={n.id}>
                <button onClick={() => select(n.id)} className={cn('block w-full rounded-2xl px-3.5 py-3 text-left transition-colors', n.id === selectedId ? 'row-active' : 'hover:bg-[var(--line)]')}>
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">{n.title.trim() || 'Untitled'}</span>
                    <span className="shrink-0 text-[0.78rem] text-ink-3">{when(n.updated_at)}</span>
                  </span>
                  {n.text.trim() && <span className="mt-0.5 block truncate text-[0.86rem] text-ink-2">{n.text.trim().slice(0, 90)}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Vault note" className={cn('glass min-w-0 rounded-3xl p-5 md:p-7', !selected && 'max-md:hidden')}>
        {selected ? (
          <div>
            <div className="mb-3 flex items-center justify-between">
              <button className="flex items-center gap-1 text-[0.9rem] font-medium text-ink-2 md:hidden" onClick={() => select(null)}><ChevronLeftIcon size={18} />All notes</button>
              <span className="inline-flex items-center gap-1.5 text-[0.82rem] text-ink-3 max-md:hidden"><VaultIcon size={14} />Encrypted on this device before it is saved or synced</span>
              <Button size="sm" variant="danger" onClick={() => { if (window.confirm('Delete this note from your vault for good?')) { void store.remove(selected.id); setSelectedId(null) } }}>Delete</Button>
            </div>
            {selected.unreadable ? (
              <p className="text-[0.95rem] text-ink-2">This item could not be verified, so it cannot be shown. It may be damaged, or it may have been made with a different vault key.</p>
            ) : (
              <>
                <input aria-label="Title" value={selected.title} onChange={(e) => store.edit(selected.id, { title: e.target.value })} placeholder="Title" maxLength={300} spellCheck={false} autoComplete="off" autoCorrect="off" className="display w-full bg-transparent text-[2rem] outline-none placeholder:text-ink-3" />
                <textarea aria-label="Note text" value={selected.text} onChange={(e) => store.edit(selected.id, { text: e.target.value })} placeholder="Write freely. This stays private." autoFocus={!selected.text} spellCheck={false} autoComplete="off" autoCorrect="off" className="mt-3 min-h-[50vh] w-full resize-none bg-transparent font-[family-name:var(--font-prose)] text-[1.06rem] leading-[1.75] outline-none placeholder:text-ink-3" />
              </>
            )}
          </div>
        ) : (
          <div className="grid place-items-center py-16 text-center max-md:hidden">
            <span className="lg grid size-14 place-items-center rounded-2xl text-accent"><VaultIcon size={26} /></span>
            <p className="mt-3 font-medium">Pick a note or start a new one</p>
            <p className="mt-1 max-w-[30ch] text-[0.88rem] text-ink-3">Only you can read what is in here.</p>
          </div>
        )}
      </section>
    </div>
  )
}
