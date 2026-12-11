import { AnimatePresence, motion } from 'framer-motion'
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
import { AnimatedNumber, Button, Card, CardHeader, EmptyState, rise, stagger } from '@/ui'
import { BellIcon, CheckIcon, CloudIcon, JournalIcon, NotesIcon, PinIcon, SparkIcon, TasksIcon } from '@/ui/icons'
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
      <div className="field-input rounded-2xl px-4 py-3">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => (e.metaKey || e.ctrlKey) && e.key === 'Enter' && void save()}
        placeholder="Capture a thought the moment it arrives"
        aria-label="Quick note"
        rows={4}
        className="w-full resize-none bg-transparent font-[family-name:var(--font-prose)] text-[1.15rem] leading-relaxed outline-none placeholder:text-ink-3"
      />
      </div>
      <div className="mt-4 flex items-center justify-between">
        <span className="text-[0.82rem] text-ok" role="status">
          <AnimatePresence>
            {saved && (
              <motion.span initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="inline-flex items-center gap-1.5">
                <CheckIcon size={14} /> Saved to your notes
              </motion.span>
            )}
          </AnimatePresence>
        </span>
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
    <ul className="-mx-2 flex flex-col gap-0.5">
      {list.map((n) => (
        <li key={n.id}>
          <button onClick={() => navigate(`/notes/${n.id}`)} className="block w-full rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-[var(--accent-soft)]">
            <span className="block font-medium [overflow-wrap:anywhere]">{displayTitle(n)}</span>
            {preview(n, 90) && <span className="block truncate text-[0.82rem] text-ink-2">{preview(n, 90)}</span>}
          </button>
        </li>
      ))}
    </ul>
  )
}

function TaskLines({ tasks, empty, today, compact }: { tasks: Task[]; empty: React.ReactNode; today: string; compact?: boolean }) {
  const { store } = useTasks()
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set())
  if (tasks.length === 0) return <>{empty}</>
  // The check draws first, then the row folds away once the task is saved as done.
  const complete = (id: string) => {
    setLeaving((s) => new Set(s).add(id))
    window.setTimeout(() => void store.setCompleted(id, true), 380)
  }
  return (
    <ul className="divide-y divide-[var(--line)]">
      <AnimatePresence initial={false}>
        {tasks.slice(0, 6).map((t) => {
          const late = !!t.due_date && t.due_date < today
          const done = leaving.has(t.id)
          return (
            <motion.li
              key={t.id}
              layout="position"
              exit={{ opacity: 0, height: 0, paddingTop: 0, paddingBottom: 0 }}
              transition={{ type: 'spring', stiffness: 380, damping: 36 }}
              className="flex items-center gap-3 overflow-hidden py-2.5"
            >
              {!compact && (
                <span className={`w-16 shrink-0 text-[0.82rem] tabular-nums ${late ? 'font-medium text-warn' : 'text-ink-3'}`}>
                  {late ? 'Overdue' : t.due_time ?? 'Any time'}
                </span>
              )}
              <motion.button
                aria-label={`Mark ${t.title} done`}
                onClick={() => complete(t.id)}
                whileTap={{ scale: 0.85 }}
                animate={{ backgroundColor: done ? 'var(--accent)' : 'rgb(0 0 0 / 0)', borderColor: done ? 'var(--accent)' : 'var(--line-strong)' }}
                transition={{ duration: 0.2 }}
                className="grid size-[1.3rem] shrink-0 place-items-center rounded-full border-[1.5px] hover:border-accent"
              >
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden>
                  <motion.path
                    d="M2.4 6.4 4.9 8.8 9.6 3.4"
                    stroke="var(--accent-fg)"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    initial={false}
                    animate={{ pathLength: done ? 1 : 0, opacity: done ? 1 : 0 }}
                    transition={{ duration: 0.28, delay: done ? 0.05 : 0 }}
                  />
                </svg>
              </motion.button>
              <Link to="/tasks" className={`min-w-0 flex-1 text-[0.95rem] [overflow-wrap:anywhere] transition-colors duration-300 ${done ? 'text-ink-3 line-through' : ''}`}>{t.title}</Link>
              {compact && <span className="shrink-0 text-[0.8rem] tabular-nums text-ink-3">{formatDue(t.due_date, t.due_time)}</span>}
            </motion.li>
          )
        })}
      </AnimatePresence>
      {tasks.length > 6 && <li className="pt-2.5 text-[0.82rem] text-ink-3">and {tasks.length - 6} more</li>}
    </ul>
  )
}

const HIDE_KEY = 'sanctuary:hide-getting-started'

/** A short, honest checklist for a brand new space. It disappears once everything is done. */
function GettingStarted({ steps }: { steps: { label: string; hint: string; to: string; done: boolean }[] }) {
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(HIDE_KEY) === '1'
    } catch {
      return false
    }
  })
  const left = steps.filter((s) => !s.done).length
  if (hidden || left === 0) return null
  return (
    <Card>
      <CardHeader
        icon={<SparkIcon size={18} />}
        title="Make it yours"
        action={
          <button
            className="text-[0.86rem] font-medium text-ink-3 hover:text-ink"
            onClick={() => {
              setHidden(true)
              try {
                localStorage.setItem(HIDE_KEY, '1')
              } catch {
                /* private mode: hiding for this visit is enough */
              }
            }}
          >
            Hide
          </button>
        }
      />
      <p className="mb-3 text-[0.92rem] text-ink-2">
        {left === steps.length ? 'Three small steps to settle in. Each one takes less than a minute.' : `${left} ${left === 1 ? 'step' : 'steps'} left.`}
      </p>
      <ul className="-mx-2 flex flex-col gap-0.5">
        {steps.map((st) => (
          <li key={st.label}>
            <Link to={st.to} className="flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-[var(--accent-soft)]">
              <span className={`grid size-6 shrink-0 place-items-center rounded-full border-[1.5px] ${st.done ? 'border-accent bg-accent text-accent-fg' : 'border-[var(--line-strong)]'}`}>
                {st.done && <CheckIcon size={13} />}
              </span>
              <span className="min-w-0">
                <span className={`block font-medium ${st.done ? 'text-ink-3 line-through' : ''}`}>{st.label}</span>
                {!st.done && <span className="block text-[0.82rem] text-ink-3">{st.hint}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function Stat({ value, label, warn }: { value: number; label: string; warn?: boolean }) {
  return (
    <div className="glass rounded-2xl px-4 py-3 md:px-5 md:py-4">
      <dd className={`display text-[1.75rem] leading-none md:text-[2.3rem] ${warn && value > 0 ? 'text-warn' : ''}`}><AnimatedNumber value={value} /></dd>
      <dt className="mt-2 text-[0.8rem] leading-snug text-ink-3">{label}</dt>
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
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4 md:mb-10">
        <div>
          <p className="text-[0.95rem] text-ink-3">{formatLongDate(now)}</p>
          <h1 className="display mt-2 text-[2.6rem] md:text-[3.8rem]">
            {greetingFor(now)}
            {name ? `, ${name}` : ''}
          </h1>
        </div>
        <SyncBadge />
      </header>

      <motion.div variants={stagger} initial="hidden" animate="show" className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <motion.dl variants={rise} aria-label="This week at a glance" className="grid grid-cols-2 gap-3 md:grid-cols-5 lg:col-span-2 [&>*:last-child]:col-span-2 md:[&>*:last-child]:col-span-1">
          <Stat value={openCount} label="Open tasks" />
          <Stat value={overdue} label="Overdue" warn />
          <Stat value={doneThisWeek} label="Done, last 7 days" />
          <Stat value={journalDays} label="Journal days, last 7" />
          <Stat value={noteCount} label="Notes" />
        </motion.dl>

        <div className="flex min-w-0 flex-col gap-6">
          <motion.div variants={rise} className="empty:hidden">
            <GettingStarted
              steps={[
                { label: 'Write your first note', hint: 'Use Quick note below, or open Notes.', to: '/notes', done: noteCount > 0 },
                { label: 'Plan a task', hint: 'Give it a day and it will show up here.', to: '/tasks', done: tasks.some(isLive) },
                { label: 'Write a journal entry', hint: 'A few honest lines about today.', to: '/journal', done: journal.some((j) => !j.deleted_at) },
              ]}
            />
          </motion.div>
          <motion.div variants={rise}>
            <Card className="md:p-7">
              <CardHeader icon={<NotesIcon size={18} />} title="Quick note" action={<Link to="/notes" className="text-[0.86rem] font-medium text-accent">Open notes</Link>} />
              <QuickNote />
            </Card>
          </motion.div>

          <motion.div variants={rise}>
            <Card>
              <CardHeader icon={<TasksIcon size={18} />} title="Today's tasks" action={<Link to="/tasks" className="text-[0.86rem] font-medium text-accent">Open tasks</Link>} />
              {overdue > 0 && <p className="mb-1 text-[0.84rem] text-warn">{overdue} overdue</p>}
              <TaskLines tasks={todays} today={today} empty={<EmptyState compact icon={<CheckIcon />} title="A clear day" body="Tasks you plan for today will gather here." />} />
            </Card>
          </motion.div>

          <motion.div variants={rise}>
            <Card>
              <CardHeader icon={<JournalIcon size={18} />} title="Today's journal" />
              <p className="max-w-[46ch] font-[family-name:var(--font-prose)] text-[1.08rem] leading-relaxed text-ink-2">
                {todayEntries.length > 0
                  ? `You have written ${todayEntries.length === 1 ? 'an entry' : `${todayEntries.length} entries`} today. Thank you for making the time.`
                  : 'A quiet page for how today felt is waiting for you.'}
              </p>
              <Link to="/journal" className="mt-5 inline-block">
                <Button variant="glass" size="sm">{todayEntries.length > 0 ? 'Open today' : "Write today's entry"}</Button>
              </Link>
            </Card>
          </motion.div>
        </div>

        <aside className="flex min-w-0 flex-col gap-6" aria-label="At a glance">
          <motion.div variants={rise}>
            <Card>
              <CardHeader icon={<BellIcon size={18} />} title="Reminders" />
              <TaskLines tasks={reminders} today={today} compact empty={<EmptyState compact icon={<BellIcon />} title="Nothing on the horizon" body="Tasks with a time in the next day will appear in order." />} />
            </Card>
          </motion.div>
          <motion.div variants={rise}>
            <Card>
              <CardHeader icon={<PinIcon size={18} />} title="Pinned notes" />
              <NoteLinks pinned />
            </Card>
          </motion.div>
          <motion.div variants={rise}>
            <Card>
              <CardHeader icon={<SparkIcon size={18} />} title="Recently edited" />
              <NoteLinks pinned={false} />
            </Card>
          </motion.div>
          <motion.div variants={rise}>
            <Card>
              <CardHeader icon={<CloudIcon size={18} />} title="Sync" action={<SyncBadge />} />
              <p className="text-[0.9rem] text-ink-2">{syncLabel(sync).detail}</p>
              <p className="mt-3 text-[0.84rem] text-ink-3">
                Last successful sync: {sync.lastSyncAt ? new Date(sync.lastSyncAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'not yet'}
              </p>
            </Card>
          </motion.div>
        </aside>

      </motion.div>
    </div>
  )
}
