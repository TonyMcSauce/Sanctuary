import type { SubtaskWire, TaskFields, TaskWire } from '@/services/sync/protocol'

export type Subtask = SubtaskWire

export interface Task extends TaskWire {
  owner_id: string
  /** The field values the cloud last confirmed. Only fields that differ from this are uploaded. Local only. */
  synced_fields?: TaskFields
}

export type TaskView = 'today' | 'upcoming' | 'all' | 'done'

export const PRIORITIES = [
  { value: 0, label: 'None' },
  { value: 1, label: 'Low' },
  { value: 2, label: 'Medium' },
  { value: 3, label: 'High' },
] as const
