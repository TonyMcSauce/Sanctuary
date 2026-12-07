import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { addDays, formatLong, localDate } from '@/lib/dates'
import { useNotes, useTasks } from '@/modules/notes/NotesProvider'
import { Button, EmptyState, cn } from '@/ui'
import { TasksIcon } from '@/ui/icons'
import { MonthCalendar } from './MonthCalendar'
import { counts, filterTasks, isLive, tasksDueOn } from './model'
import { TaskRow } from './TaskRow'
import { TaskSheet } from './TaskSheet'
import type { TaskView } from './types'

type Tab = TaskView | 'calendar'
const TABS: { id: Tab; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'all', label: 'All' },
  { id: 'done', label: 'Done' },
  { id: 'calendar', label: 'Calendar' },
]

const EMPTY: Record<TaskView, { title: string; body: string }> = {
  today: { title: 'A clear day', body: 'Nothing is due today. Add a task, or enjoy the space.' },
  upcoming: { title: 'Nothing coming up', body: 'Tasks with a future date will wait here for you.' },
  all: { title: 'No open tasks', body: 'Add your first task above. It is saved on this device straight away.' },
  done: { title: 'Nothing completed yet', body: 'Tasks you finish will be kept here.' },
}

export default function TasksModule() {
  const { tasks, store, ready, error } = useTasks()
  const { journal } = useNotes()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const tab = (TABS.find((t) => t.id === params.get('view'))?.id ?? 'today') as Tab
  const [query, setQuery] = useState('')
  const [title, setTitle] = useState('')
  const [dueChoice, setDueChoice] = useState<'auto' | 'today' | 'tomorrow' | 'none'>('auto')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [day, setDay] = useState(localDate())
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (params.get('add')) {
      input.current?.focus()
      const next = new URLSearchParams(params)
      next.delete('add')
      setParams(next, { replace: true })
    }
  }, [params, setParams])

  const tabCounts = useMemo(() => counts(tasks), [tasks])
  const visible = useMemo(() => (tab === 'calendar' ? [] : filterTasks(tasks, tab, query)), [tasks, tab, query])
  const selected = tasks.find((t) => t.id === selectedId && isLive(t)) ?? null
  const taskDates = useMemo(() => {
    const m = new Map<string, number>()
    for (const t of tasks) if (isLive(t) && !t.completed_at && t.due_date) m.set(t.due_date, (m.get(t.due_date) ?? 0) + 1)
    return m
  }, [tasks])
  const journalDates = useMemo(() => new Set(journal.filter((j) => !j.deleted_at && j.entry_date).map((j) => j.entry_date as string)), [journal])
  const dayEntries = journal.filter((j) => !j.deleted_at && j.entry_date === day)

  const setTab = (id: Tab) => {
    const next = new URLSearchParams(params)
    next.set('view', id)
    setParams(next, { replace: true })
  }

  const defaultDue = (): string | null => {
    const choice = dueChoice === 'auto' ? (tab === 'today' ? 'today' : tab === 'upcoming' ? 'tomorrow' : tab === 'calendar' ? 'day' : 'none') : dueChoice
    return choice === 'today' ? localDate() : choice === 'tomorrow' ? addDays(localDate(), 1) : choice === 'day' ? day : null
  }
  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    const created = await store.create({ title, due_date: defaultDue() })
    if (created) setTitle('')
  }

  const dueLabel = dueChoice === 'auto' ? (tab === 'calendar' ? formatLong(day) : tab === 'today' ? 'Today' : tab === 'upcoming' ? 'Tomorrow' : 'No date') : { today: 'Today', tomorrow: 'Tomorrow', none: 'No date' }[dueChoice]

  return (
    <div className="mx-auto max-w-3xl">
      <header className="mb-5">
        <p className="eyebrow">Plan</p>
        <h1 className="display mt-1 text-[2.2rem] leading-tight md:text-[2.8rem]">Tasks</h1>
      </header>

      <div role="tablist" aria-label="Task views" className="no-scrollbar -mx-1 mb-4 flex gap-1 overflow-x-auto px-1">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={cn('flex h-10 shrink-0 items-center gap-2 rounded-xl px-3.5 text-[0.9rem] font-medium transition-colors', tab === t.id ? 'bg-accent-soft text-ink' : 'text-ink-2 hover:bg-[var(--line)] hover:text-ink')}>
            {t.label}
            {t.id !== 'calendar' && tabCounts[t.id] > 0 && <span className="text-[0.75rem] text-ink-3">{tabCounts[t.id]}</span>}
          </button>
        ))}
      </div>

      <form onSubmit={add} className="mb-1 flex gap-2">
        <input ref={input} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a task" aria-label="Add a task"
          className="hairline h-12 min-w-0 flex-1 rounded-xl bg-transparent px-4 text-[1rem] outline-none focus:border-[var(--accent-line)]" />
        <Button type="submit" size="lg" disabled={!title.trim()}>Add</Button>
      </form>
      <div className="mb-5 flex flex-wrap items-center gap-1.5 text-[0.8rem] text-ink-3">
        <span>Due:</span>
        {(['today', 'tomorrow', 'none'] as const).map((c) => (
          <button key={c} onClick={() => setDueChoice(dueChoice === c ? 'auto' : c)} aria-pressed={dueChoice === c}
            className={cn('rounded-lg px-2.5 py-1 transition-colors', dueChoice === c ? 'bg-accent-soft text-ink' : 'hover:bg-[var(--line)]')}>
            {c === 'none' ? 'No date' : c === 'today' ? 'Today' : 'Tomorrow'}
          </button>
        ))}
        <span className="ml-1">New tasks go to: <b className="font-medium text-ink-2">{dueLabel}</b></span>
      </div>

      {error ? (
        <EmptyState icon={<TasksIcon />} title="Your tasks could not be opened" body={error} />
      ) : !ready ? (
        <div className="flex flex-col gap-2">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-14 rounded-xl" />)}</div>
      ) : tab === 'calendar' ? (
        <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <MonthCalendar selected={day} onSelect={setDay} taskDates={taskDates} journalDates={journalDates} />
          <section aria-label={formatLong(day)}>
            <h2 className="display mb-2 text-[1.25rem]">{formatLong(day)}</h2>
            <ul className="flex flex-col">
              {tasksDueOn(tasks, day).map((t) => (
                <TaskRow key={t.id} task={t} onToggle={(d) => void store.setCompleted(t.id, d)} onOpen={() => setSelectedId(t.id)} />
              ))}
            </ul>
            {tasksDueOn(tasks, day).length === 0 && <p className="py-2 text-[0.9rem] text-ink-3">No tasks due this day.</p>}
            <div className="mt-4 border-t border-line pt-3">
              <p className="eyebrow mb-1">Journal</p>
              {dayEntries.length === 0 ? <p className="text-[0.9rem] text-ink-3">No entry for this day.</p> : dayEntries.map((j) => (
                <button key={j.id} onClick={() => navigate(`/journal?day=${day}`)} className="block w-full rounded-lg px-2 py-2 text-left hover:bg-[var(--line)]">
                  <span className="block truncate font-medium">{j.title || formatLong(day)}</span>
                  <span className="line-clamp-1 text-[0.82rem] text-ink-2">{j.plain_text}</span>
                </button>
              ))}
              <Link to={`/journal?day=${day}`} className="mt-1 inline-block px-2 text-[0.85rem] font-medium text-accent">{dayEntries.length ? 'Open this day' : 'Write about this day'}</Link>
            </div>
          </section>
        </div>
      ) : (
        <>
          {(tab === 'all' || tab === 'done') && (
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search tasks" aria-label="Search tasks"
              className="hairline mb-3 h-10 w-full rounded-xl bg-transparent px-3.5 text-[0.92rem] outline-none focus:border-[var(--accent-line)]" />
          )}
          {visible.length === 0 ? (
            <EmptyState icon={<TasksIcon />} title={query ? 'No matching tasks' : EMPTY[tab].title} body={query ? 'Try fewer or different words.' : EMPTY[tab].body} />
          ) : (
            <ul className="flex flex-col">
              {visible.map((t) => (
                <TaskRow key={t.id} task={t} onToggle={(d) => void store.setCompleted(t.id, d)} onOpen={() => setSelectedId(t.id)} />
              ))}
            </ul>
          )}
        </>
      )}
      <TaskSheet task={selected} store={store} onClose={() => setSelectedId(null)} />
    </div>
  )
}
