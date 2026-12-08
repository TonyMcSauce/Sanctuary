import { motion } from 'framer-motion'
import { dueState, formatDue } from '@/lib/dates'
import { cn } from '@/ui'
import { subtaskProgress } from './model'
import type { Task } from './types'

const PRIORITY_COLOUR = ['', 'bg-ink-3', 'bg-warn', 'bg-danger']
const PRIORITY_NAME = ['', 'Low priority', 'Medium priority', 'High priority']

export function TaskRow({ task, onToggle, onOpen }: { task: Task; onToggle: (done: boolean) => void; onOpen: () => void }) {
  const done = !!task.completed_at
  const state = done ? 'none' : dueState(task.due_date, task.due_time)
  const progress = subtaskProgress(task)
  return (
    <motion.li
      layout="position"
      exit={{ opacity: 0, height: 0 }}
      transition={{ type: 'spring', stiffness: 380, damping: 36 }}
      className="group flex items-start gap-3 overflow-hidden rounded-2xl px-3 py-3 hover:bg-[var(--line)]"
    >
      <motion.button
        role="checkbox"
        aria-checked={done}
        aria-label={done ? `Mark "${task.title}" as not done` : `Mark "${task.title}" as done`}
        onClick={() => onToggle(!done)}
        whileTap={{ scale: 0.85 }}
        animate={{ backgroundColor: done ? 'var(--accent)' : 'rgb(0 0 0 / 0)', borderColor: done ? 'var(--accent)' : 'var(--line-strong)' }}
        transition={{ duration: 0.2 }}
        className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border-2 hover:border-accent"
      >
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" aria-hidden>
          <motion.path
            d="m5 12.5 4.5 4.5L19 7.5"
            stroke="var(--accent-fg)"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={false}
            animate={{ pathLength: done ? 1 : 0, opacity: done ? 1 : 0 }}
            transition={{ duration: 0.28 }}
          />
        </svg>
      </motion.button>
      <button onClick={onOpen} className="min-w-0 flex-1 text-left">
        <span className={cn('block break-words font-medium transition-colors duration-300', done && 'text-ink-3 line-through')}>{task.title}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.78rem] text-ink-3">
          {task.due_date && (
            <span className={cn(state === 'overdue' && 'font-medium text-danger', state === 'today' && 'font-medium text-accent')}>
              {state === 'overdue' ? 'Overdue, ' : ''}
              {formatDue(task.due_date, task.due_time)}
            </span>
          )}
          {task.priority > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span className={cn('size-2 rounded-full', PRIORITY_COLOUR[task.priority])} aria-hidden />
              {PRIORITY_NAME[task.priority]}
            </span>
          )}
          {progress.total > 0 && <span>{progress.done} of {progress.total} steps</span>}
          {task.tags.slice(0, 3).map((t) => <span key={t}>#{t}</span>)}
        </span>
      </button>
    </motion.li>
  )
}
