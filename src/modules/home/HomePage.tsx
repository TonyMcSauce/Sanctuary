import { motion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { SyncBadge } from '@/app/AppShell'
import { useUser } from '@/app/AuthProvider'
import { useOnline } from '@/app/useOnline'
import { Button, Card, CardHeader, EmptyState, Pill } from '@/ui'
import { BellIcon, ChartIcon, CheckIcon, CloudIcon, JournalIcon, NotesIcon, PinIcon, SparkIcon, TasksIcon } from '@/ui/icons'
import { firstNameFor, formatLongDate, greetingFor } from './greeting'

const container = { hidden: {}, show: { transition: { staggerChildren: 0.06 } } }
const item = { hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] as const } } }

function Cell({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <motion.div variants={item} className={className}>
      {children}
    </motion.div>
  )
}

export function HomePage() {
  const user = useUser()
  const online = useOnline()
  const now = new Date()
  const name = firstNameFor(user)

  return (
    <motion.div variants={container} initial="hidden" animate="show">
      <Cell>
        <header className="mb-8 flex flex-wrap items-end justify-between gap-4 md:mb-10">
          <div>
            <p className="eyebrow">{formatLongDate(now)}</p>
            <h1 className="display mt-2 text-[2.4rem] leading-[1.08] md:text-[3.2rem]">
              {greetingFor(now)}
              {name && <span className="text-ink-2">, {name}</span>}
            </h1>
          </div>
          <SyncBadge />
        </header>
      </Cell>

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        <Cell className="md:col-span-2 xl:col-span-2">
          <Card className="h-full">
            <CardHeader icon={<NotesIcon size={18} />} title="Quick note" action={<Pill tone="accent">Milestone 2</Pill>} />
            <div className="hairline rounded-2xl bg-[var(--line)]/40 p-4 text-ink-3">
              <p className="text-[0.95rem]">Capture a thought the moment it arrives.</p>
              <p className="mt-6 text-[0.8rem]">Notes switch on in Milestone 2, with automatic saving and offline writing.</p>
            </div>
          </Card>
        </Cell>

        <Cell>
          <Card className="h-full">
            <CardHeader icon={<CloudIcon size={18} />} title="Sync" action={<SyncBadge />} />
            <p className="text-[0.92rem] text-ink-2">
              {online ? 'You are connected.' : 'You are offline.'} Offline writing and automatic cloud sync arrive in Milestone 3.
            </p>
            <div className="mt-4 flex items-center justify-between rounded-2xl bg-[var(--line)]/40 px-4 py-3 text-[0.85rem]">
              <span className="text-ink-3">Last successful sync</span>
              <span className="font-medium">Not yet</span>
            </div>
          </Card>
        </Cell>

        <Cell>
          <Card className="h-full">
            <CardHeader icon={<TasksIcon size={18} />} title="Today's tasks" action={<Pill>Milestone 4</Pill>} />
            <EmptyState compact icon={<CheckIcon />} title="A clear day" body="Tasks you plan for today will gather here." />
          </Card>
        </Cell>

        <Cell>
          <Card className="h-full">
            <CardHeader icon={<BellIcon size={18} />} title="Reminders" action={<Pill>Milestone 4</Pill>} />
            <EmptyState compact icon={<BellIcon />} title="Nothing on the horizon" body="Reminders you set will appear in order." />
          </Card>
        </Cell>

        <Cell>
          <Card className="h-full">
            <CardHeader icon={<PinIcon size={18} />} title="Pinned notes" action={<Pill>Milestone 2</Pill>} />
            <EmptyState compact icon={<PinIcon />} title="Nothing pinned" body="Pin the notes you reach for most." />
          </Card>
        </Cell>

        <Cell className="md:col-span-2 xl:col-span-2">
          <Card className="h-full">
            <CardHeader icon={<SparkIcon size={18} />} title="Recently edited" action={<Pill>Milestone 2</Pill>} />
            <EmptyState compact icon={<NotesIcon />} title="Your notes will live here" body="The notes you touched last will be one tap away." />
          </Card>
        </Cell>

        <Cell>
          <Card className="h-full">
            <CardHeader icon={<JournalIcon size={18} />} title="Today's journal" action={<Pill>Milestone 4</Pill>} />
            <p className="text-[0.92rem] text-ink-2">A quiet page for how today felt will be waiting here each morning.</p>
            <Link to="/journal" className="mt-4 inline-block">
              <Button variant="glass" size="sm">See what is planned</Button>
            </Link>
          </Card>
        </Cell>

        <Cell className="md:col-span-2 xl:col-span-3">
          <Card>
            <CardHeader icon={<ChartIcon size={18} />} title="Productivity overview" action={<Pill>Milestone 4</Pill>} />
            <p className="text-[0.92rem] text-ink-2">Once you have notes, tasks and journal entries, a gentle summary of your week will appear here. There is nothing to measure yet.</p>
          </Card>
        </Cell>
      </div>
    </motion.div>
  )
}
