/**
 * Calendar dates in this app are plain local dates written YYYY-MM-DD, never timestamps.
 * "Today" is the person's today, wherever they are, so a task due on the 5th stays due on the 5th.
 */

const pad = (n: number) => String(n).padStart(2, '0')

export const localDate = (d: Date = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const localTime = (d: Date = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`

export function parseLocalDate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(s: string, days: number): string {
  const d = parseLocalDate(s)
  d.setDate(d.getDate() + days)
  return localDate(d)
}

export function addMonths(year: number, month: number, delta: number): { year: number; month: number } {
  const d = new Date(year, month + delta, 1)
  return { year: d.getFullYear(), month: d.getMonth() }
}

export interface GridDay {
  date: string
  inMonth: boolean
}

/** Six weeks, Monday first, covering the given month (month is 0 to 11). */
export function monthGrid(year: number, month: number): GridDay[] {
  const first = new Date(year, month, 1)
  const offset = (first.getDay() + 6) % 7
  const days: GridDay[] = []
  for (let i = 0; i < 42; i++) {
    const d = new Date(year, month, 1 - offset + i)
    days.push({ date: localDate(d), inMonth: d.getMonth() === month })
  }
  return days
}

export type DueState = 'none' | 'overdue' | 'today' | 'tomorrow' | 'upcoming'

export function dueState(dueDate: string | null, dueTime: string | null, now: Date = new Date()): DueState {
  if (!dueDate) return 'none'
  const today = localDate(now)
  if (dueDate < today) return 'overdue'
  if (dueDate === today) return dueTime && dueTime < localTime(now) ? 'overdue' : 'today'
  return dueDate === addDays(today, 1) ? 'tomorrow' : 'upcoming'
}

const dayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const longFormat = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
export const formatShort = (date: string) => dayFormat.format(parseLocalDate(date))
export const formatLong = (date: string) => longFormat.format(parseLocalDate(date))

export function formatDue(dueDate: string | null, dueTime: string | null, now: Date = new Date()): string {
  if (!dueDate) return ''
  const state = dueState(dueDate, dueTime, now)
  const day = dueDate === localDate(now) ? 'Today' : state === 'tomorrow' ? 'Tomorrow' : formatShort(dueDate)
  return dueTime ? `${day}, ${dueTime}` : day
}

/** The moment a task with a time is due, in the person's local time. */
export function dueMoment(dueDate: string | null, dueTime: string | null): Date | null {
  if (!dueDate || !dueTime) return null
  const [h, m] = dueTime.split(':').map(Number)
  const d = parseLocalDate(dueDate)
  d.setHours(h, m, 0, 0)
  return d
}
