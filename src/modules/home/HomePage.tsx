import { motion } from 'framer-motion'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { displayTitle, preview } from '@/modules/notes/model'
import { useNotes, useSync } from '@/modules/notes/NotesProvider'
import { syncLabel } from '@/services/sync/label'
import type { DocJSON } from '@/modules/notes/types'
import { SyncBadge } from '@/app/AppShell'
import { useUser } from '@/app/AuthProvider'
import { Button, Card, CardHeader, EmptyState, Pill } from '@/ui'
import { BellIcon, ChartIcon, CheckIcon, CloudIcon, JournalIcon, NotesIcon, PinIcon, SparkIcon, TasksIcon } from '@/ui/icons'
import { firstNameFor, formatLongDate, greetingFor } from './greeting'

const container = { hidden: {}, show: { transition: { staggerChildren: 0.06 } } }
const item = { hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] as const } } }

function Cell({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <motion.div variants={item} className={className}>
      {children}
    </motion.div>
  )
}

function textToDoc(text: string): DocJSON {
  return {
    type: 'doc',
    content: text.split('\n').map((line) => (line ? { type: 'paragraph', content: [{ type: 'text', text: line }] } : { type: 'paragraph' })),
  }
}

function QuickNote() {
  const { store } = useNotes()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const save = async () => {
    if (!text.trim()) return
    setBusy(true)
    try {
      // First line becomes the title, the rest the body.
      const [first, ...rest] = text.trim().split('\n')
      const body = rest.join('\n').trim()
      await store.createNote({ title: first.slice(0, 120), content: body ? textToDoc(body) : null, plain_text: body })
      setText('')
      setSaved(true)
      setTimeout(() => setSaved(false), 2500)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => (e.metaKey || e.ctrlKey) && e.key === 'Enter' && void save()}
        placeholder="Capture a thought the moment it arrives"
        aria-label="Quick note"
        rows={4}
        className="hairline w-full resize-none rounded-xl bg-transparent p-4 text-[0.95rem] outline-none focus:border-[var(--accent-line)]"
      />
      <div className="mt-3 flex items-center justify-between">
        <span className="text-[0.82rem] text-ok" role="status">{saved ? 'Saved to your notes.' : ''}</span>
        <Button size="sm" loading={busy} disabled={!text.trim()} onClick={save}>Save note</Button>
      </div>
    </>
  )
}

function NoteLinks({ pinned }: { pinned: boolean }) {
  const { notes, ready } = useNotes()
  const navigate = useNavigate()
  const list = notes
    .filter((n) => !n.deleted_at && (pinned ? n.pinned : true))
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .slice(0, pinned ? 4 : 5)
  if (!ready) return <div className="skeleton h-16 rounded-xl" />
  if (list.length === 0)
    return pinned ? (
      <EmptyState compact icon={<PinIcon />} title="Nothing pinned" body="Pin the notes you reach for most." />
    ) : (
      <EmptyState compact icon={<NotesIcon />} title="Your notes will live here" body="The notes you touched last will be one tap away." />
    )
  return (
    <ul className="flex flex-col">
      {list.map((n) => (
        <li key={n.id}>
          <button onClick={() => navigate(`/notes/${n.id}`)} className="block w-full rounded-lg px-2 py-2.5 text-left hover:bg-[var(--line)]">
            <span className="block truncate font-medium">{displayTitle(n)}</span>
            {preview(n, 90) && <span className="block truncate text-[0.82rem] text-ink-2">{preview(n, 90)}</span>}
          </button>
        </li>
      ))}
    </ul>
  )
}

export function HomePage() {
  const user = useUser()
  const sync = useSync()
  const now = new Date()
  const name = firstNameFor(user)

  return (
    <motion.div variants={container} initial="hidden" animate="show">
      <Cell>
        <header className="mb-8 flex flex-wrap items-end justify-between gap-4 md:mb-10">
          <div>
            <p className="eyebrow">{formatLongDate(now)}</p>
            <h1 className="display mt-2 text-[2.4rem] leading-[1.08] md:text-[3.2rem]">
              {greetingFor(now)}
              {name && <span className="text-ink-2">, {name}</span>}
            </h1>
          </div>
          <SyncBadge />
        </header>
      </Cell>

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        <Cell className="md:col-span-2 xl:col-span-2">
          <Card className="h-full">
            <CardHeader icon={<NotesIcon size={18} />} title="Quick note" action={<Link to="/notes" className="text-[0.82rem] font-medium text-accent">Open notes</Link>} />
            <QuickNote />
          </Card>
        </Cell>

        <Cell>
          <Card className="h-full">
            <CardHeader icon={<CloudIcon size={18} />} title="Sync" action={<SyncBadge />} />
            <p className="text-[0.92rem] text-ink-2">{syncLabel(sync).detail}</p>
            <div className="mt-4 flex items-center justify-between rounded-xl bg-[var(--line)] px-4 py-3 text-[0.85rem]">
              <span className="text-ink-3">Last successful sync</span>
              <span className="font-medium">{sync.lastSyncAt ? new Date(sync.lastSyncAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'Not yet'}</span>
            </div>
          </Card>
        </Cell>

        <Cell>
          <Card className="h-full">
            <CardHeader icon={<TasksIcon size={18} />} title="Today's tasks" action={<Pill>Milestone 4</Pill>} />
            <EmptyState compact icon={<CheckIcon />} title="A clear day" body="Tasks you plan for today will gather here." />
          </Card>
        </Cell>

        <Cell>
          <Card className="h-full">
            <CardHeader icon={<BellIcon size={18} />} title="Reminders" action={<Pill>Milestone 4</Pill>} />
            <EmptyState compact icon={<BellIcon />} title="Nothing on the horizon" body="Reminders you set will appear in order." />
          </Card>
        </Cell>

        <Cell>
          <Card className="h-full">
            <CardHeader icon={<PinIcon size={18} />} title="Pinned notes" />
            <NoteLinks pinned />
          </Card>
        </Cell>

        <Cell className="md:col-span-2 xl:col-span-2">
          <Card className="h-full">
            <CardHeader icon={<SparkIcon size={18} />} title="Recently edited" />
            <NoteLinks pinned={false} />
          </Card>
        </Cell>

        <Cell>
          <Card className="h-full">
            <CardHeader icon={<JournalIcon size={18} />} title="Today's journal" action={<Pill>Milestone 4</Pill>} />
            <p className="text-[0.92rem] text-ink-2">A quiet page for how today felt will be waiting here each morning.</p>
            <Link to="/journal" className="mt-4 inline-block">
              <Button variant="glass" size="sm">See what is planned</Button>
            </Link>
          </Card>
        </Cell>

        <Cell className="md:col-span-2 xl:col-span-3">
          <Card>
            <CardHeader icon={<ChartIcon size={18} />} title="Productivity overview" action={<Pill>Milestone 4</Pill>} />
            <p className="text-[0.92rem] text-ink-2">Once you have notes, tasks and journal entries, a gentle summary of your week will appear here. There is nothing to measure yet.</p>
          </Card>
        </Cell>
      </div>
    </motion.div>
  )
}
