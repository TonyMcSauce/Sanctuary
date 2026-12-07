import { addDays, localDate } from '@/lib/dates'
import type { Task, TaskView } from './types'

export const isDone = (t: Task) => !!t.completed_at
export const isLive = (t: Task) => !t.deleted_at

/** Highest priority first, then soonest due, then oldest created. Undated tasks come after dated ones. */
export function compareOpen(a: Task, b: Task): number {
  return (
    b.priority - a.priority ||
    (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999') ||
    (a.due_time ?? '99:99').localeCompare(b.due_time ?? '99:99') ||
    a.created_at.localeCompare(b.created_at)
  )
}

export function filterTasks(tasks: Task[], view: TaskView, query: string, now: Date = new Date()): Task[] {
  const today = localDate(now)
  const q = query.trim().toLowerCase()
  const live = tasks.filter(isLive).filter((t) => !q || `${t.title}\n${t.details}\n${t.tags.join(' ')}`.toLowerCase().includes(q))
  switch (view) {
    case 'today':
      // Today and anything overdue that is still open.
      return live.filter((t) => !isDone(t) && !!t.due_date && t.due_date <= today).sort(compareOpen)
    case 'upcoming':
      return live.filter((t) => !isDone(t) && !!t.due_date && t.due_date > today).sort(compareOpen)
    case 'done':
      return live.filter(isDone).sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''))
    default:
      return live.filter((t) => !isDone(t)).sort(compareOpen)
  }
}

export function counts(tasks: Task[], now: Date = new Date()) {
  return Object.fromEntries((['today', 'upcoming', 'all', 'done'] as const).map((v) => [v, filterTasks(tasks, v, '', now).length])) as Record<TaskView, number>
}

export const subtaskProgress = (t: Task) => ({ done: t.subtasks.filter((s) => s.done).length, total: t.subtasks.length })

/** Open tasks due on a given local date, for the calendar. */
export const tasksDueOn = (tasks: Task[], date: string) => tasks.filter((t) => isLive(t) && t.due_date === date).sort(compareOpen)

/** Tasks with a time set that fall in the next `hours` hours, still open. Used by Reminders. */
export function upcomingReminders(tasks: Task[], now: Date, hours = 24): Task[] {
  const end = new Date(now.getTime() + hours * 3_600_000)
  return tasks
    .filter((t) => isLive(t) && !isDone(t) && t.due_date && t.due_time)
    .filter((t) => {
      const [h, m] = (t.due_time as string).split(':').map(Number)
      const [y, mo, d] = (t.due_date as string).split('-').map(Number)
      const at = new Date(y, mo - 1, d, h, m)
      return at >= new Date(now.getTime() - 3_600_000) && at <= end
    })
    .sort(compareOpen)
}

export function weekStart(now: Date = new Date()): string {
  const today = localDate(now)
  const day = (now.getDay() + 6) % 7
  return addDays(today, -day)
}
