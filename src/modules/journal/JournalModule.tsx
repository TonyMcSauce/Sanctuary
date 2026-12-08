import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { addDays, formatLong, formatShort, localDate } from '@/lib/dates'
import { NoteEditor, type SaveState } from '@/modules/notes/NoteEditor'
import { preview } from '@/modules/notes/model'
import { useNotes } from '@/modules/notes/NotesProvider'
import { Button, IconButton, Segmented, cn } from '@/ui'
import { ChevronLeftIcon, ChevronRightIcon } from '@/ui/icons'

export const MOODS = [
  { id: 'great', label: 'Great' },
  { id: 'good', label: 'Good' },
  { id: 'okay', label: 'Okay' },
  { id: 'low', label: 'Low' },
  { id: 'rough', label: 'Rough' },
] as const

const PROMPTS = [
  'What is one thing that went better than you expected today?',
  'What are you grateful for right now?',
  'What is taking up space in your mind? Put it down here.',
  'Describe a small moment from today that you want to remember.',
  'What did you learn about yourself this week?',
  'What would make tomorrow feel like a good day?',
  'Who made a difference to you recently, and how?',
  'What are you proud of, however small?',
  'What do you need more of, and what do you need less of?',
  'Write about something you are looking forward to.',
  'What is a worry you could set down for tonight?',
  'How did your body and energy feel today?',
]
const promptFor = (date: string) => PROMPTS[[...date].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % PROMPTS.length]

export default function JournalModule() {
  const { journal, store, ready, error, remoteRev } = useNotes()
  const [params, setParams] = useSearchParams()
  const today = localDate()
  const day = /^\d{4}-\d{2}-\d{2}$/.test(params.get('day') ?? '') ? (params.get('day') as string) : today
  const [activeId, setActiveId] = useState<string | null>(null)
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const [busy, setBusy] = useState(false)

  const entries = useMemo(() => journal.filter((j) => !j.deleted_at && j.entry_date === day).sort((a, b) => a.created_at.localeCompare(b.created_at)), [journal, day])
  const entry = entries.find((e) => e.id === activeId) ?? entries[0] ?? null
  const recent = useMemo(
    () => journal.filter((j) => !j.deleted_at && j.entry_date && j.entry_date !== day).sort((a, b) => (b.entry_date as string).localeCompare(a.entry_date as string) || b.created_at.localeCompare(a.created_at)).slice(0, 12),
    [journal, day],
  )

  const go = (date: string) => {
    setActiveId(null)
    const next = new URLSearchParams(params)
    if (date === today) next.delete('day')
    else next.set('day', date)
    setParams(next, { replace: true })
  }
  const start = async () => {
    setBusy(true)
    try {
      const created = await store.createNote({ kind: 'journal', entry_date: day })
      setActiveId(created.id)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <header className="mb-6">
        <p className="eyebrow">Reflect</p>
        <h1 className="display mt-1 text-[2.4rem] leading-tight md:text-[3.2rem]">Journal</h1>
      </header>

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <IconButton label="Previous day" onClick={() => go(addDays(day, -1))}><ChevronLeftIcon size={20} /></IconButton>
        <input type="date" aria-label="Choose a day" value={day} max={today} onChange={(e) => e.target.value && go(e.target.value)}
          className="field-input h-10 rounded-full px-4 text-[0.92rem] outline-none" />
        <IconButton label="Next day" onClick={() => go(addDays(day, 1))} disabled={day >= today}><ChevronRightIcon size={20} /></IconButton>
        {day !== today && <Button size="sm" variant="glass" onClick={() => go(today)}>Today</Button>}
        <h2 className="display ml-1 text-[1.3rem]">{formatLong(day)}</h2>
      </div>

      {error ? (
        <p role="alert" className="text-danger">{error}</p>
      ) : !ready ? (
        <div className="skeleton h-64 rounded-3xl" />
      ) : !entry ? (
        <section className="glass rounded-[2rem] p-7 text-center md:p-12">
          <p className="eyebrow">A prompt for this day</p>
          <p className="mx-auto mt-4 max-w-lg font-[family-name:var(--font-prose)] text-[1.6rem] italic leading-snug">{promptFor(day)}</p>
          <p className="mx-auto mt-3 max-w-md text-[0.9rem] text-ink-2">Your journal is private to your account and saved on this device as you type.</p>
          <Button className="mt-6" size="lg" loading={busy} onClick={start}>{day === today ? "Write today's entry" : 'Write an entry for this day'}</Button>
        </section>
      ) : (
        <section aria-label="Journal entry">
          {entries.length > 1 && (
            <div className="mb-2 flex flex-wrap gap-1.5" role="tablist" aria-label="Entries for this day">
              {entries.map((e, i) => (
                <button key={e.id} role="tab" aria-selected={e.id === entry.id} onClick={() => setActiveId(e.id)}
                  className={cn('rounded-full px-3.5 py-1.5 text-[0.82rem]', e.id === entry.id ? 'bg-accent-soft font-medium text-accent' : 'text-ink-2 hover:bg-[var(--line)]')}>
                  Entry {i + 1}
                </button>
              ))}
            </div>
          )}
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <span className="text-[0.82rem] text-ink-3">Mood</span>
            <Segmented
              kind="radio"
              label="How was your day"
              value={entry.mood as (typeof MOODS)[number]['id'] | null}
              onChange={(id) => void store.updateMood(entry.id, entry.mood === id ? null : id)}
              items={MOODS.map((m) => ({ id: m.id, label: m.label }))}
            />
          </div>
          <p className="mb-3 font-[family-name:var(--font-prose)] text-[0.95rem] italic text-ink-3">{promptFor(day)}</p>
          <div className="glass flex h-[58dvh] min-h-[22rem] flex-col overflow-hidden rounded-3xl">
            <NoteEditor key={`${entry.id}:${remoteRev[entry.id] ?? 0}`} store={store} note={entry} readOnly={false} onSaveState={setSaveState} hideTitle placeholder="Write freely. Nobody is reading but you." />
          </div>
          <div className="mt-2 flex items-center justify-between text-[0.8rem] text-ink-3">
            <span role="status">{saveState === 'saving' ? 'Saving…' : saveState === 'conflict' ? 'Kept as a separate entry' : 'Saved on this device'}</span>
            <span className="flex gap-4">
              <button className="hover:text-ink" onClick={start}>Add another entry</button>
              <button className="hover:text-danger" onClick={() => { if (window.confirm('Move this entry to Trash? You can restore it from Notes, Trash.')) void store.trashNote(entry.id) }}>Move to Trash</button>
            </span>
          </div>
        </section>
      )}

      {recent.length > 0 && (
        <section className="mt-10" aria-label="Recent entries">
          <h2 className="eyebrow mb-2">Recent entries</h2>
          <ul className="flex flex-col">
            {recent.map((j) => (
              <li key={j.id}>
                <button onClick={() => go(j.entry_date as string)} className="block w-full rounded-2xl px-3 py-3 text-left transition-colors hover:bg-[var(--line)]">
                  <span className="flex items-center gap-2">
                    <span className="font-medium">{formatShort(j.entry_date as string)}</span>
                    {j.mood && <span className="rounded-full bg-[var(--line)] px-2 py-0.5 text-[0.7rem] text-ink-2">{MOODS.find((m) => m.id === j.mood)?.label ?? j.mood}</span>}
                  </span>
                  {preview(j, 110) && <span className="mt-0.5 line-clamp-2 block text-[0.84rem] text-ink-2">{preview(j, 110)}</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
