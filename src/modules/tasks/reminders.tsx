import { AnimatePresence, motion } from 'framer-motion'
import { useCallback, useEffect, useRef, useState } from 'react'
import { dueMoment, formatDue } from '@/lib/dates'
import { useTasks } from '@/modules/notes/NotesProvider'
import { Button } from '@/ui'
import { BellIcon } from '@/ui/icons'
import { isDone, isLive } from './model'
import type { Task } from './types'

const SEEN_KEY = 'sanctuary:reminded'
const ENABLED_KEY = 'sanctuary:reminders'
const WINDOW_MS = 12 * 3_600_000

const readSeen = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]')
  } catch {
    return []
  }
}
const writeSeen = (list: string[]) => {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(list.slice(-200)))
  } catch {
    /* storage unavailable: reminders may repeat after a reload, which is harmless */
  }
}

export const remindersEnabled = () => {
  try {
    return localStorage.getItem(ENABLED_KEY) !== '0'
  } catch {
    return true
  }
}
export const setRemindersEnabled = (on: boolean) => {
  try {
    localStorage.setItem(ENABLED_KEY, on ? '1' : '0')
  } catch {
    /* ignore */
  }
}

/** The key that makes a reminder fire once: the task plus the exact moment it was due. */
export const reminderKey = (t: Task) => `${t.id}@${t.due_date}T${t.due_time}`

/** Tasks whose time has arrived (within the last 12 hours), still open, and not yet announced. */
export function dueReminders(tasks: Task[], now: Date, seen: string[]): Task[] {
  return tasks.filter((t) => {
    if (!isLive(t) || isDone(t)) return false
    const at = dueMoment(t.due_date, t.due_time)
    return !!at && at <= now && now.getTime() - at.getTime() <= WINDOW_MS && !seen.includes(reminderKey(t))
  })
}

/**
 * Reminders only fire while Sanctuary is open. A web app cannot wake a closed phone without a
 * push service, and that is not set up yet. This host checks while the app is open and shows
 * a banner, plus a system notification if the person has allowed them.
 */
export function RemindersHost() {
  const { tasks, store } = useTasks()
  const [active, setActive] = useState<Task[]>([])
  const tasksRef = useRef(tasks)
  tasksRef.current = tasks

  const check = useCallback(() => {
    if (!remindersEnabled()) return
    const seen = readSeen()
    const due = dueReminders(tasksRef.current, new Date(), seen)
    if (due.length === 0) return
    writeSeen([...seen, ...due.map(reminderKey)])
    setActive((current) => [...current, ...due.filter((d) => !current.some((c) => c.id === d.id))])
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      for (const t of due) {
        try {
          new Notification(t.title, { body: formatDue(t.due_date, t.due_time), tag: t.id })
        } catch {
          /* some browsers only allow notifications from a service worker */
        }
      }
    }
  }, [])

  useEffect(() => {
    check()
    const timer = setInterval(check, 20_000)
    const onVisible = () => document.visibilityState === 'visible' && check()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [check, tasks])

  const dismiss = (id: string) => setActive((a) => a.filter((t) => t.id !== id))

  return (
    <div className="pointer-events-none fixed inset-x-0 top-[calc(0.75rem+var(--safe-top))] z-40 flex flex-col items-center gap-2 px-4" aria-live="polite">
      <AnimatePresence>
        {active.map((t) => (
          <motion.div key={t.id} initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }}
            className="glass-strong pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl p-3.5" role="status">
            <span className="text-accent"><BellIcon size={20} /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[0.78rem] text-ink-3">Reminder, {formatDue(t.due_date, t.due_time)}</span>
              <span className="block font-medium [overflow-wrap:anywhere]">{t.title}</span>
            </span>
            <Button size="sm" variant="glass" onClick={() => { void store.setCompleted(t.id, true); dismiss(t.id) }}>Done</Button>
            <Button size="sm" variant="ghost" onClick={() => dismiss(t.id)}>Dismiss</Button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}
