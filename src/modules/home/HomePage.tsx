import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { displayTitle, preview } from '@/modules/notes/model'
import { useNotes, useSync, useTasks } from '@/modules/notes/NotesProvider'
import { filterTasks, isDone, isLive, upcomingReminders } from '@/modules/tasks/model'
import { addDays, formatDue, localDate } from '@/lib/dates'
import { syncLabel } from '@/services/sync/label'
import type { DocJSON } from '@/modules/notes/types'
import type { Task } from '@/modules/tasks/types'
import { SyncBadge } from '@/app/AppShell'
import { useUser } from '@/app/AuthProvider'
import { Button, Card, CardHeader, EmptyState } from '@/ui'
import { BellIcon, ChartIcon, CheckIcon, CloudIcon, JournalIcon, NotesIcon, PinIcon, SparkIcon, TasksIcon } from '@/ui/icons'
import { firstNameFor, formatLongDate, greetingFor } from './greeting'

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
        className="hairline w-full resize-none rounded-xl bg-[var(--surface)] p-4 font-[family-name:var(--font-prose)] text-[1.02rem] leading-relaxed outline-none focus:border-[var(--accent-line)]"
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
    <ul className="divide-y divide-[var(--line)]">
      {list.map((n) => (
        <li key={n.id}>
          <button onClick={() => navigate(`/notes/${n.id}`)} className="block w-full py-2.5 text-left hover:text-accent">
            <span className="block truncate font-medium">{displayTitle(n)}</span>
            {preview(n, 90) && <span className="block truncate text-[0.82rem] text-ink-2">{preview(n, 90)}</span>}
          </button>
        </li>
      ))}
    </ul>
  )
}

function TaskLines({ tasks, empty, today, compact }: { tasks: Task[]; empty: React.ReactNode; today: string; compact?: boolean }) {
  const { store } = useTasks()
  if (tasks.length === 0) return <>{empty}</>
  return (
    <ul className="divide-y divide-[var(--line)]">
      {tasks.slice(0, 6).map((t) => {
        const late = !!t.due_date && t.due_date < today
        return (
          <li key={t.id} className="flex items-center gap-3 py-2.5">
            {!compact && (
              <span className={`w-16 shrink-0 text-[0.82rem] tabular-nums ${late ? 'font-medium text-warn' : 'text-ink-3'}`}>
                {late ? 'Overdue' : t.due_time ?? 'Any time'}
              </span>
            )}
            <button
              aria-label={`Mark ${t.title} done`}
              onClick={() => void store.setCompleted(t.id, true)}
              className="size-[1.15rem] shrink-0 rounded-md border-[1.5px] border-[var(--line-strong)] hover:border-accent hover:bg-accent-soft"
            />
            <Link to="/tasks" className="min-w-0 flex-1 truncate text-[0.95rem]">{t.title}</Link>
            {compact && <span className="shrink-0 text-[0.8rem] tabular-nums text-ink-3">{formatDue(t.due_date, t.due_time)}</span>}
          </li>
        )
      })}
      {tasks.length > 6 && <li className="pt-2.5 text-[0.82rem] text-ink-3">and {tasks.length - 6} more</li>}
    </ul>
  )
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="md:px-5 md:first:pl-0 md:last:pr-0">
      <dd className="display text-[1.9rem]">{value}</dd>
      <dt className="mt-1 text-[0.82rem] text-ink-3">{label}</dt>
    </div>
  )
}

export function HomePage() {
  const user = useUser()
  const sync = useSync()
  const now = new Date()
  const name = firstNameFor(user)
  const { notes, journal } = useNotes()
  const { tasks } = useTasks()
  const today = localDate(now)
  const todays = filterTasks(tasks, 'today', '', now)
  const overdue = todays.filter((t) => (t.due_date as string) < today).length
  const reminders = upcomingReminders(tasks, now)
  const todayEntries = journal.filter((j) => !j.deleted_at && j.entry_date === today)
  const weekFrom = addDays(today, -6)
  const doneThisWeek = tasks.filter((t) => isLive(t) && isDone(t) && localDate(new Date(t.completed_at as string)) >= weekFrom).length
  const openCount = tasks.filter((t) => isLive(t) && !isDone(t)).length
  const journalDays = new Set(journal.filter((j) => !j.deleted_at && j.entry_date && j.entry_date >= weekFrom).map((j) => j.entry_date)).size
  const noteCount = notes.filter((n) => !n.deleted_at).length

  return (
    <div>
      <header className="mb-10 flex flex-wrap items-end justify-between gap-4 md:mb-12">
        <div>
          <p className="eyebrow">{formatLongDate(now)}</p>
          <h1 className="display mt-2 text-[2.5rem] md:text-[3.6rem]">
            {greetingFor(now)}
            {name ? `, ${name}` : ''}
          </h1>
        </div>
        <SyncBadge />
      </header>

      <div className="grid gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="flex min-w-0 flex-col gap-12">
          <Card className="!border-t-0 !pt-0">
            <CardHeader icon={<NotesIcon size={18} />} title="Quick note" action={<Link to="/notes" className="text-[0.86rem] font-medium text-accent">Open notes</Link>} />
            <QuickNote />
          </Card>

          <Card>
            <CardHeader icon={<TasksIcon size={18} />} title="Today's tasks" action={<Link to="/tasks" className="text-[0.86rem] font-medium text-accent">Open tasks</Link>} />
            {overdue > 0 && <p className="mb-1 text-[0.84rem] text-warn">{overdue} overdue</p>}
            <TaskLines tasks={todays} today={today} empty={<EmptyState compact icon={<CheckIcon />} title="A clear day" body="Tasks you plan for today will gather here." />} />
          </Card>

          <Card>
            <CardHeader icon={<JournalIcon size={18} />} title="Today's journal" />
            <p className="max-w-[46ch] font-[family-name:var(--font-prose)] text-[1.05rem] leading-relaxed text-ink-2">
              {todayEntries.length > 0
                ? `You have written ${todayEntries.length === 1 ? 'an entry' : `${todayEntries.length} entries`} today. Thank you for making the time.`
                : 'A quiet page for how today felt is waiting for you.'}
            </p>
            <Link to="/journal" className="mt-4 inline-block">
              <Button variant="glass" size="sm">{todayEntries.length > 0 ? 'Open today' : "Write today's entry"}</Button>
            </Link>
          </Card>
        </div>

        <aside className="flex min-w-0 flex-col gap-10" aria-label="At a glance">
          <Card>
            <CardHeader icon={<BellIcon size={18} />} title="Reminders" />
            <TaskLines tasks={reminders} today={today} compact empty={<EmptyState compact icon={<BellIcon />} title="Nothing on the horizon" body="Tasks with a time in the next day will appear in order." />} />
          </Card>
          <Card>
            <CardHeader icon={<PinIcon size={18} />} title="Pinned notes" />
            <NoteLinks pinned />
          </Card>
          <Card>
            <CardHeader icon={<SparkIcon size={18} />} title="Recently edited" />
            <NoteLinks pinned={false} />
          </Card>
          <Card>
            <CardHeader icon={<CloudIcon size={18} />} title="Sync" action={<SyncBadge />} />
            <p className="text-[0.9rem] text-ink-2">{syncLabel(sync).detail}</p>
            <p className="mt-3 text-[0.84rem] text-ink-3">
              Last successful sync: {sync.lastSyncAt ? new Date(sync.lastSyncAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'not yet'}
            </p>
          </Card>
        </aside>
      </div>

      <Card className="mt-14">
        <CardHeader icon={<ChartIcon size={18} />} title="Productivity overview" />
        <dl className="grid grid-cols-2 gap-x-6 gap-y-6 md:flex md:divide-x md:divide-[var(--line)]">
          <Stat value={doneThisWeek} label="Tasks completed, last 7 days" />
          <Stat value={openCount} label="Open tasks" />
          <Stat value={overdue} label="Overdue" />
          <Stat value={journalDays} label="Journal days, last 7 days" />
          <Stat value={noteCount} label="Notes" />
        </dl>
      </Card>
    </div>
  )
}
