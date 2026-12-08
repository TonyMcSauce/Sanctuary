import { AnimatePresence, motion } from 'framer-motion'
import { useRef, useState } from 'react'
import { addMonths, localDate, monthGrid } from '@/lib/dates'
import { IconButton, cn, springLens } from '@/ui'
import { ChevronLeftIcon, ChevronRightIcon } from '@/ui/icons'

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const monthFormat = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' })

/** A month grid. Days are marked with a dot for tasks due and a ring for journal entries. */
export function MonthCalendar({
  selected, onSelect, taskDates, journalDates,
}: { selected: string; onSelect: (date: string) => void; taskDates: Map<string, number>; journalDates: Set<string> }) {
  const [shown, setShown] = useState(() => {
    const [y, m] = selected.split('-').map(Number)
    return { year: y, month: m - 1 }
  })
  const today = localDate()
  const grid = monthGrid(shown.year, shown.month)
  const direction = useRef(1)
  const move = (delta: number) => {
    direction.current = delta
    setShown((s) => addMonths(s.year, s.month, delta))
  }

  return (
    <div className="glass rounded-3xl p-3 sm:p-4">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="display text-[1.25rem]">{monthFormat.format(new Date(shown.year, shown.month, 1))}</h2>
        <div className="flex items-center gap-0.5">
          <IconButton label="Previous month" onClick={() => move(-1)}><ChevronLeftIcon size={20} /></IconButton>
          <button className="rounded-lg px-2.5 py-1.5 text-[0.82rem] font-medium text-ink-2 hover:text-ink" onClick={() => { const [y, m] = today.split('-').map(Number); direction.current = 0; setShown({ year: y, month: m - 1 }); onSelect(today) }}>Today</button>
          <IconButton label="Next month" onClick={() => move(1)}><ChevronRightIcon size={20} /></IconButton>
        </div>
      </div>
      <div className="grid grid-cols-7 text-center text-[0.72rem] text-ink-3">{WEEKDAYS.map((d) => <span key={d} className="py-1">{d}</span>)}</div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={`${shown.year}-${shown.month}`}
          initial={{ opacity: 0, x: direction.current * 18 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: direction.current * -18 }}
          transition={{ duration: 0.16 }}
          className="grid grid-cols-7 gap-1"
          role="grid"
          aria-label="Calendar"
        >
          {grid.map(({ date, inMonth }) => {
            const tasks = taskDates.get(date) ?? 0
            const entry = journalDates.has(date)
            const isSelected = date === selected
            return (
              <button
                key={date}
                role="gridcell"
                aria-selected={isSelected}
                aria-label={`${date}${tasks ? `, ${tasks} ${tasks === 1 ? 'task' : 'tasks'} due` : ''}${entry ? ', journal entry' : ''}`}
                onClick={() => onSelect(date)}
                className={cn(
                  'relative grid aspect-square place-items-center rounded-full text-[0.9rem] transition-colors',
                  !inMonth && 'text-ink-3/60',
                  isSelected ? 'text-accent-fg' : date === today ? 'bg-accent-soft font-semibold text-accent' : 'hover:bg-[var(--line)]',
                  entry && !isSelected && 'ring-1 ring-inset ring-[var(--accent-line)]',
                )}
              >
                {isSelected && <motion.span layoutId="calendar-day" aria-hidden className="btn-accent absolute inset-0.5 rounded-full" transition={springLens} />}
                <span className="relative">{Number(date.slice(8))}</span>
                {tasks > 0 && <span className={cn('absolute bottom-1.5 size-1.5 rounded-full', isSelected ? 'bg-accent-fg' : 'bg-accent')} aria-hidden />}
              </button>
            )
          })}
        </motion.div>
      </AnimatePresence>
      <p className="mt-3 flex items-center gap-4 text-[0.76rem] text-ink-3">
        <span className="inline-flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-accent" /> Tasks due</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded-md ring-1 ring-[var(--accent-line)]" /> Journal entry</span>
      </p>
    </div>
  )
}
