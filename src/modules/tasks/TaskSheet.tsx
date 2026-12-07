import { useEffect, useRef, useState } from 'react'
import { Button, Sheet, cn } from '@/ui'
import { normaliseTag } from '@/modules/notes/model'
import type { TasksStore } from './store'
import { PRIORITIES, type Task } from './types'

const inputClass = 'hairline h-11 w-full rounded-xl bg-transparent px-3.5 text-[0.95rem] outline-none focus:border-[var(--accent-line)]'

/** Edit one task. Text fields save when you leave them or close the sheet, everything else saves at once. */
export function TaskSheet({ task, store, onClose }: { task: Task | null; store: TasksStore; onClose: () => void }) {
  return (
    <Sheet open={!!task} onClose={onClose} title="Task details">
      {task && <TaskForm key={task.id} task={task} store={store} onClose={onClose} />}
    </Sheet>
  )
}

function TaskForm({ task, store, onClose }: { task: Task; store: TasksStore; onClose: () => void }) {
  const [title, setTitle] = useState(task.title)
  const [details, setDetails] = useState(task.details)
  const [step, setStep] = useState('')
  const [tag, setTag] = useState('')
  const latest = useRef({ title, details })
  latest.current = { title, details }

  // Save any typed text when the sheet closes, even if no field lost focus.
  useEffect(
    () => () => {
      const { title: t, details: d } = latest.current
      const stored = store.getTask(task.id)
      if (stored && t.trim() && (t !== stored.title || d !== stored.details)) void store.edit(task.id, { title: t.trim(), details: d })
    },
    [store, task.id],
  )

  return (
    <div className="flex max-h-[70dvh] flex-col gap-4 overflow-y-auto pr-1">
      <input
        aria-label="Task title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={() => title.trim() && title !== task.title && void store.edit(task.id, { title: title.trim() })}
        className={cn(inputClass, 'display h-12 text-[1.2rem]')}
      />
      <textarea
        aria-label="Notes"
        value={details}
        rows={3}
        placeholder="Notes"
        onChange={(e) => setDetails(e.target.value)}
        onBlur={() => details !== task.details && void store.edit(task.id, { details })}
        className="hairline w-full resize-none rounded-xl bg-transparent p-3.5 text-[0.95rem] outline-none focus:border-[var(--accent-line)]"
      />
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1.5 text-[0.82rem] font-medium">
          Due date
          <input type="date" value={task.due_date ?? ''} onChange={(e) => void store.edit(task.id, { due_date: e.target.value || null, due_time: e.target.value ? task.due_time : null })} className={cn(inputClass, 'font-normal')} />
        </label>
        <label className="flex flex-col gap-1.5 text-[0.82rem] font-medium">
          Time
          <input type="time" value={task.due_time ?? ''} disabled={!task.due_date} onChange={(e) => void store.edit(task.id, { due_time: e.target.value || null })} className={cn(inputClass, 'font-normal disabled:opacity-50')} />
        </label>
      </div>
      <div>
        <p className="mb-1.5 text-[0.82rem] font-medium">Priority</p>
        <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Priority">
          {PRIORITIES.map((p) => (
            <button key={p.value} role="radio" aria-checked={task.priority === p.value} onClick={() => void store.edit(task.id, { priority: p.value })}
              className={cn('h-10 rounded-lg text-[0.85rem] transition-colors', task.priority === p.value ? 'bg-accent text-accent-fg' : 'hairline text-ink-2 hover:text-ink')}>
              {p.label}
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-1.5 text-[0.82rem] font-medium">Steps</p>
        <ul className="mb-2 flex flex-col">
          {task.subtasks.map((s) => (
            <li key={s.id} className="flex items-center gap-2.5 py-1">
              <input type="checkbox" checked={s.done} onChange={() => void store.toggleSubtask(task.id, s.id)} aria-label={s.title} className="size-4 accent-[var(--accent)]" />
              <span className={cn('min-w-0 flex-1 break-words text-[0.92rem]', s.done && 'text-ink-3 line-through')}>{s.title}</span>
              <button className="text-[0.78rem] text-ink-3 hover:text-danger" aria-label={`Remove step ${s.title}`} onClick={() => void store.removeSubtask(task.id, s.id)}>Remove</button>
            </li>
          ))}
        </ul>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void store.addSubtask(task.id, step); setStep('') }}>
          <input value={step} onChange={(e) => setStep(e.target.value)} placeholder="Add a step" aria-label="Add a step" className={cn(inputClass, 'h-10')} />
          <Button size="sm" variant="glass" type="submit">Add</Button>
        </form>
      </div>
      <div>
        <p className="mb-1.5 text-[0.82rem] font-medium">Tags</p>
        <div className="mb-2 flex flex-wrap gap-1.5">
          {task.tags.length === 0 && <span className="text-[0.82rem] text-ink-3">No tags yet.</span>}
          {task.tags.map((t) => (
            <button key={t} aria-label={`Remove tag ${t}`} onClick={() => void store.edit(task.id, { tags: task.tags.filter((x) => x !== t) })} className="rounded-lg bg-[var(--line)] px-2.5 py-1 text-[0.82rem] text-ink-2 hover:text-danger">#{t} ×</button>
          ))}
        </div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const n = normaliseTag(tag); if (n && !task.tags.includes(n)) void store.edit(task.id, { tags: [...task.tags, n].sort() }); setTag('') }}>
          <input value={tag} onChange={(e) => setTag(e.target.value)} placeholder="Add a tag" aria-label="Add a tag" className={cn(inputClass, 'h-10')} />
          <Button size="sm" variant="glass" type="submit">Add</Button>
        </form>
      </div>
      <div className="flex flex-wrap gap-2 border-t border-line pt-4">
        <Button variant="glass" onClick={() => void store.setCompleted(task.id, !task.completed_at)}>{task.completed_at ? 'Mark as not done' : 'Mark as done'}</Button>
        <Button variant="danger" onClick={() => { void store.remove(task.id); onClose() }}>Delete task</Button>
      </div>
    </div>
  )
}
