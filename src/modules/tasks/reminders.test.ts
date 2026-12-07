import { describe, expect, it } from 'vitest'
import { dueReminders, reminderKey } from './reminders'
import type { Task } from './types'

const task = (o: Partial<Task>): Task => ({
  id: 't', owner_id: 'u', version: 1, created_at: 'x', updated_at: 'x', deleted_at: null, title: 'T', details: '', due_date: '2026-03-05', due_time: '09:00',
  priority: 0, completed_at: null, subtasks: [], tags: [], ...o,
})

describe('dueReminders', () => {
  const now = new Date(2026, 2, 5, 9, 30)
  it('fires for a task whose time has passed, once', () => {
    const t = task({})
    expect(dueReminders([t], now, [])).toHaveLength(1)
    expect(dueReminders([t], now, [reminderKey(t)])).toHaveLength(0)
  })
  it('does not fire early, for done or deleted tasks, tasks without a time, or very old ones', () => {
    expect(dueReminders([task({ due_time: '10:00' })], now, [])).toHaveLength(0)
    expect(dueReminders([task({ completed_at: 'x' })], now, [])).toHaveLength(0)
    expect(dueReminders([task({ deleted_at: 'x' })], now, [])).toHaveLength(0)
    expect(dueReminders([task({ due_time: null })], now, [])).toHaveLength(0)
    expect(dueReminders([task({ due_date: '2026-03-01' })], now, [])).toHaveLength(0)
  })
  it('fires again if the task is moved to a new time', () => {
    const t = task({})
    const moved = task({ due_time: '09:15' })
    expect(dueReminders([moved], now, [reminderKey(t)])).toHaveLength(1)
  })
})
