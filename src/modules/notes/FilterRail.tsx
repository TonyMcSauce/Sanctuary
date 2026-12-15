import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button, cn } from '@/ui'
import { childrenOf } from './model'
import { useNotes } from './NotesProvider'
import type { Folder } from './types'

function useSetFilter() {
  const navigate = useNavigate()
  return (query: Record<string, string>) => navigate({ pathname: '/notes', search: new URLSearchParams(query).toString() })
}

function Row({ label, active, count, onClick, depth = 0 }: { label: string; active: boolean; count?: number; onClick: () => void; depth?: number }) {
  return (
    <button
      onClick={onClick}
      aria-current={active ? 'true' : undefined}
      style={{ paddingLeft: `${0.75 + depth * 0.9}rem` }}
      className={cn('flex min-h-10 w-full items-center gap-2 rounded-xl py-1 pr-3 text-left text-[0.9rem] transition-colors', active ? 'row-active font-medium text-ink' : 'text-ink-2 hover:bg-[var(--line)] hover:text-ink')}
    >
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere] leading-tight">{label}</span>
      {count !== undefined && <span className="text-[0.75rem] text-ink-3">{count}</span>}
    </button>
  )
}

export function FilterRail({ tags, className, onNavigate }: { tags: { tag: string; count: number }[]; className?: string; onNavigate?: () => void }) {
  const { notes, allNotes, folders, store } = useNotes()
  const [params] = useSearchParams()
  const setFilter = useSetFilter()
  const view = params.get('view')
  const folderId = params.get('folder')
  const tag = params.get('tag')
  const [adding, setAdding] = useState<{ parent: string | null } | null>(null)
  const [name, setName] = useState('')
  const go = (q: Record<string, string>) => {
    setFilter(q)
    onNavigate?.()
  }
  const live = notes.filter((n) => !n.deleted_at)
  const countIn = (id: string) => live.filter((n) => n.folder_id === id).length

  const submit = async () => {
    const parent = adding?.parent ?? null
    const folder = await store.createFolder(name, parent)
    setAdding(null)
    setName('')
    if (folder) go({ folder: folder.id })
  }

  const renderFolders = (parent: string | null, depth: number): React.ReactNode =>
    childrenOf(folders, parent).map((f: Folder) => (
      <div key={f.id}>
        <div className="group flex items-center">
          <div className="min-w-0 flex-1"><Row label={f.name} depth={depth} count={countIn(f.id)} active={folderId === f.id} onClick={() => go({ folder: f.id })} /></div>
          {folderId === f.id && (
            <span className="flex shrink-0 gap-0.5 pl-1">
              <button className="rounded-md px-1.5 py-1 text-[0.72rem] text-ink-3 hover:text-ink" onClick={() => setAdding({ parent: f.id })}>+ Sub</button>
              <button className="rounded-md px-1.5 py-1 text-[0.72rem] text-ink-3 hover:text-ink" onClick={() => { const n = window.prompt('Rename folder', f.name); if (n) void store.renameFolder(f.id, n) }}>Rename</button>
              <button className="rounded-md px-1.5 py-1 text-[0.72rem] text-danger" onClick={() => { if (window.confirm(`Delete "${f.name}"? Its notes move up one level and are not deleted.`)) { void store.deleteFolder(f.id); go({}) } }}>Delete</button>
            </span>
          )}
        </div>
        {renderFolders(f.id, depth + 1)}
      </div>
    ))

  return (
    <nav aria-label="Folders and tags" className={cn('min-h-0 flex-col gap-5 overflow-y-auto', className ?? 'flex')}>
      <div className="flex flex-col gap-0.5">
        <Row label="All notes" count={live.length} active={!view && !folderId && !tag} onClick={() => go({})} />
        <Row label="Favourites" count={live.filter((n) => n.favourite).length} active={view === 'favourites'} onClick={() => go({ view: 'favourites' })} />
        <Row label="Trash" count={allNotes.filter((n) => n.deleted_at).length} active={view === 'trash'} onClick={() => go({ view: 'trash' })} />
      </div>
      <div>
        <div className="mb-1 flex items-center justify-between px-3"><span className="eyebrow">Folders</span>
          <button className="text-[0.78rem] font-medium text-accent" onClick={() => setAdding({ parent: null })}>New folder</button>
        </div>
        {adding && (
          <form className="mb-2 flex flex-wrap items-center gap-2 px-1" onSubmit={(e) => { e.preventDefault(); void submit() }}>
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Folder name" aria-label="Folder name" className="field-input h-10 w-full rounded-full px-4 text-[0.9rem] outline-none" />
            <Button size="sm" type="submit">Add</Button>
            <Button size="sm" variant="ghost" type="button" onClick={() => setAdding(null)}>Cancel</Button>
          </form>
        )}
        {renderFolders(null, 0)}
        {childrenOf(folders, null).length === 0 && !adding && <p className="px-3 text-[0.82rem] text-ink-3">Folders help you group related notes.</p>}
      </div>
      {tags.length > 0 && (
        <div>
          <span className="eyebrow mb-1 block px-3">Tags</span>
          {tags.map((t) => <Row key={t.tag} label={`#${t.tag}`} count={t.count} active={tag === t.tag} onClick={() => go({ tag: t.tag })} />)}
        </div>
      )}
    </nav>
  )
}
