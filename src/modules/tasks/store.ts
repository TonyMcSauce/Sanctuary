import { modifyRecord, getAllRecords, openUserDatabase, putRecord } from '@/services/local'
import type { Subtask, Task } from './types'

export interface TasksSnapshot {
  ready: boolean
  error: string | null
  tasks: Task[]
}

export type TaskDraft = Partial<Pick<Task, 'title' | 'details' | 'due_date' | 'due_time' | 'priority' | 'tags' | 'subtasks'>>

const now = () => new Date().toISOString()
const newId = () => crypto.randomUUID()

/** All task logic, kept out of React so it can be tested directly. Mirrors NotesStore. */
export class TasksStore {
  private snapshot: TasksSnapshot = { ready: false, error: null, tasks: [] }
  private listeners = new Set<() => void>()
  private queue: Promise<unknown> = Promise.resolve()
  private db: IDBDatabase | null = null
  private channel: BroadcastChannel | null = null
  private disposed = false
  onLocalWrite: (() => void) | null = null

  constructor(readonly uid: string, private readonly instance = '') {}

  subscribe = (l: () => void) => {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }
  getSnapshot = () => this.snapshot
  private set(patch: Partial<TasksSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch }
    this.listeners.forEach((l) => l())
  }

  async init() {
    this.disposed = false
    try {
      this.db = await openUserDatabase(this.uid, undefined, this.instance)
      if (this.disposed) return
      await this.reload()
      if (typeof BroadcastChannel !== 'undefined') {
        this.channel = new BroadcastChannel(`sanctuary-tasks-${this.uid}${this.instance}`)
        this.channel.onmessage = () => void this.reload().catch(() => undefined)
      }
    } catch (error) {
      this.set({ ready: true, error: error instanceof Error ? error.message : 'Could not open your tasks on this device.' })
    }
  }

  dispose() {
    this.disposed = true
    this.channel?.close()
    this.listeners.clear()
  }

  private async reload() {
    if (!this.db || this.disposed) return
    this.set({ ready: true, error: null, tasks: await getAllRecords<Task>(this.db, 'tasks') })
  }

  /** The sync engine calls this after it changes records, and other tabs are told to look again. */
  refresh = async () => {
    await this.reload()
    this.channel?.postMessage('changed')
  }

  private enqueue<T>(job: () => Promise<T>): Promise<T> {
    const run = this.queue.then(job, job)
    this.queue = run.catch(() => undefined)
    return run
  }
  private requireDb() {
    if (!this.db) throw new Error('Your tasks are not ready yet.')
    return this.db
  }
  private wrote(task: Task) {
    const exists = this.snapshot.tasks.some((t) => t.id === task.id)
    this.set({ tasks: exists ? this.snapshot.tasks.map((t) => (t.id === task.id ? task : t)) : [...this.snapshot.tasks, task] })
    this.channel?.postMessage('changed')
    this.onLocalWrite?.()
  }

  getTask = (id: string) => this.snapshot.tasks.find((t) => t.id === id)

  create(draft: TaskDraft = {}): Promise<Task | null> {
    const title = (draft.title ?? '').trim().slice(0, 500)
    if (!title) return Promise.resolve(null)
    return this.enqueue(async () => {
      const stamp = now()
      const task: Task = {
        id: newId(), owner_id: this.uid, version: 1, created_at: stamp, updated_at: stamp, deleted_at: null,
        details: '', due_date: null, due_time: null, priority: 0, completed_at: null, subtasks: [], tags: [], ...draft, title,
      }
      await putRecord(this.requireDb(), 'tasks', task)
      this.wrote(task)
      return task
    })
  }

  /** Changes act on whatever is stored now, so two quick edits never undo each other. */
  update(id: string, change: (t: Task) => Task): Promise<Task | null> {
    return this.enqueue(async () => {
      const written = await modifyRecord<Task>(this.requireDb(), 'tasks', id, (current) =>
        current ? { ...change(current), id: current.id, version: current.version + 1, updated_at: now() } : null,
      )
      if (written) this.wrote(written)
      return written
    })
  }

  edit = (id: string, patch: TaskDraft) => this.update(id, (t) => ({ ...t, ...patch, title: patch.title === undefined ? t.title : patch.title.slice(0, 500) }))
  setCompleted = (id: string, done: boolean) => this.update(id, (t) => ({ ...t, completed_at: done ? now() : null }))
  /** Tasks are never hard deleted, so the deletion can reach other devices. They are simply hidden. */
  remove = (id: string) => this.update(id, (t) => ({ ...t, deleted_at: now() }))
  restore = (id: string) => this.update(id, (t) => ({ ...t, deleted_at: null }))

  addSubtask(id: string, title: string) {
    const clean = title.trim().slice(0, 300)
    if (!clean) return Promise.resolve(null)
    const sub: Subtask = { id: newId(), title: clean, done: false }
    return this.update(id, (t) => ({ ...t, subtasks: [...t.subtasks, sub] }))
  }
  toggleSubtask = (id: string, subId: string) => this.update(id, (t) => ({ ...t, subtasks: t.subtasks.map((s) => (s.id === subId ? { ...s, done: !s.done } : s)) }))
  removeSubtask = (id: string, subId: string) => this.update(id, (t) => ({ ...t, subtasks: t.subtasks.filter((s) => s.id !== subId) }))

  exportData() {
    return this.snapshot.tasks.filter((t) => !t.deleted_at)
  }
}
