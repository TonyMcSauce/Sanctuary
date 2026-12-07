import { LayoutGroup, motion } from 'framer-motion'
import { useCallback, useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useMatch, useNavigate } from 'react-router-dom'
import { Button, LogoMark, Pill, Sheet, Wordmark, cn } from '@/ui'
import {
  CheckIcon,
  CloudIcon,
  CloudOffIcon,
  JournalIcon,
  LibraryIcon,
  NotesIcon,
  PlusIcon,
  SettingsIcon,
  SidebarIcon,
  TasksIcon,
} from '@/ui/icons'
import { authService } from '@/services/auth'
import { NotesProvider, useNotesStore, useSync } from '@/modules/notes/NotesProvider'
import { RemindersHost } from '@/modules/tasks/reminders'
import { syncLabel } from '@/services/sync/label'
import { useAuth } from './AuthProvider'
import { BOTTOM_NAV, NAV_ITEMS, SETTINGS_ITEM, type NavItem } from './nav'
import { useOnline } from './useOnline'

const SIDEBAR_KEY = 'sanctuary:sidebar-collapsed'

function useSidebarState() {
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem(SIDEBAR_KEY)
      if (stored !== null) return stored === '1'
    } catch {
      /* ignore */
    }
    // Tablets get the compact rail by default, desktops the full sidebar.
    return window.innerWidth < 1024
  })
  const toggle = useCallback(() => {
    setCollapsed((c) => {
      try {
        localStorage.setItem(SIDEBAR_KEY, c ? '0' : '1')
      } catch {
        /* ignore */
      }
      return !c
    })
  }, [])
  return { collapsed, toggle }
}

function SidebarLink({ item, collapsed }: { item: NavItem; collapsed: boolean }) {
  return (
    <NavLink
      to={item.to}
      end={item.end}
      title={collapsed ? item.label : undefined}
      className={({ isActive }) =>
        cn(
          'relative flex h-10 items-center gap-3.5 rounded-lg px-3 text-[0.93rem] font-medium transition-colors',
          collapsed && 'justify-center px-0',
          isActive ? 'text-ink font-semibold' : 'text-ink-2 hover:text-ink',
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive && <span aria-hidden className="absolute -left-3 top-2 bottom-2 w-[3px] rounded-r-full bg-accent" />}
          <span className={cn('relative z-10', isActive && 'text-accent')}>{item.icon}</span>
          {!collapsed && <span className="relative z-10">{item.label}</span>}
        </>
      )}
    </NavLink>
  )
}

function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const { user } = useAuth()
  const initial = (user?.displayName ?? user?.email ?? '?').charAt(0).toUpperCase()
  return (
    <aside
      className="fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-line bg-bg-elev p-3 transition-[width] duration-300 ease-out md:flex"
      style={{ width: collapsed ? 72 : 264 }}
      aria-label="Primary"
    >
      <div className={cn('flex h-14 items-center', collapsed ? 'justify-center' : 'px-2')}>
        {collapsed ? <LogoMark size={34} /> : <Wordmark />}
      </div>
      <LayoutGroup id="sidebar">
        <nav className="mt-4 flex flex-1 flex-col gap-1">
          {NAV_ITEMS.map((item) => (
            <SidebarLink key={item.to} item={item} collapsed={collapsed} />
          ))}
        </nav>
        <div className="flex flex-col gap-1 border-t border-line pt-3">
          <SidebarLink item={SETTINGS_ITEM} collapsed={collapsed} />
          <button
            onClick={onToggle}
            title={`${collapsed ? 'Expand' : 'Collapse'} sidebar (Ctrl or Cmd + B)`}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={cn('flex h-10 items-center gap-3.5 rounded-lg px-3 text-[0.93rem] font-medium text-ink-2 transition-colors hover:bg-[var(--line)] hover:text-ink', collapsed && 'justify-center px-0')}
          >
            <SidebarIcon />
            {!collapsed && <span>Collapse</span>}
          </button>
          <div className={cn('mt-1 flex items-center gap-3 rounded-2xl p-2', collapsed && 'justify-center')}>
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--line)] text-sm font-semibold text-ink">{initial}</span>
            {!collapsed && (
              <span className="min-w-0 text-[0.82rem] leading-tight">
                <span className="block truncate font-medium">{user?.displayName ?? 'Your account'}</span>
                <span className="block truncate text-ink-3">{user?.email}</span>
              </span>
            )}
          </div>
        </div>
      </LayoutGroup>
    </aside>
  )
}

function BottomNav() {
  if (useMatch('/notes/:noteId')) return null
  return (
    <nav
      aria-label="Primary"
      className="glass-nav fixed inset-x-0 bottom-0 z-30 border-t pb-[var(--safe-bottom)] md:hidden"
    >
      <LayoutGroup id="bottom">
        <ul className="mx-auto grid max-w-md grid-cols-5">
          {BOTTOM_NAV.map((item) => (
            <li key={item.to}>
              <NavLink to={item.to} end={item.end} className="relative flex h-16 flex-col items-center justify-center gap-1">
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <motion.span
                        layoutId="bottom-active"
                        className="absolute inset-x-5 top-0 h-0.5 rounded-full bg-accent"
                        transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                      />
                    )}
                    <span className={cn('relative transition-colors', isActive ? 'text-accent' : 'text-ink-3')}>{item.icon}</span>
                    <span className={cn('relative text-[0.68rem] font-medium', isActive ? 'text-ink' : 'text-ink-3')}>{item.label}</span>
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </LayoutGroup>
    </nav>
  )
}

function MobileTopBar() {
  const online = useOnline()
  if (useMatch('/notes/:noteId')) return null
  return (
    <header className="flex items-center justify-between pb-2 pt-[calc(0.75rem+var(--safe-top))] md:hidden">
      <Wordmark size={32} />
      <div className="flex items-center gap-0.5">
        {!online && (
          <span className="mr-2 inline-flex items-center gap-1.5 text-[0.75rem] font-medium text-warn">
            <span className="size-2 rounded-full bg-warn" />
            Offline
          </span>
        )}
        <NavLink to="/library" aria-label="Library" className="grid size-10 place-items-center rounded-full text-ink-2 hover:bg-accent-soft">
          <LibraryIcon size={21} />
        </NavLink>
        <NavLink to="/settings" aria-label="Settings" className="grid size-10 place-items-center rounded-full text-ink-2 hover:bg-accent-soft">
          <SettingsIcon size={21} />
        </NavLink>
      </div>
    </header>
  )
}

function VerifyBanner() {
  const { user, setUser } = useAuth()
  const inNote = !!useMatch('/notes/:noteId')
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'checking' | 'error'>('idle')
  const [message, setMessage] = useState('')

  if (!user || user.emailVerified || !user.providerIds.includes('password') || inNote) return null

  const resend = async () => {
    setState('sending')
    try {
      await authService.sendVerificationEmail()
      setState('sent')
      setMessage('We have sent a fresh link to your inbox.')
    } catch (e) {
      setState('error')
      setMessage(e instanceof Error ? e.message : 'We could not send that email.')
    }
  }
  const check = async () => {
    setState('checking')
    try {
      const fresh = await authService.reloadUser()
      setUser(fresh)
      if (fresh && !fresh.emailVerified) {
        setState('idle')
        setMessage('Not verified yet. Open the link in your email, then try again.')
      }
    } catch (e) {
      setState('error')
      setMessage(e instanceof Error ? e.message : 'We could not check just now.')
    }
  }

  return (
    <div className="glass mb-5 flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between" role="status">
      <div className="min-w-0">
        <p className="text-[0.92rem] font-medium">Please verify your email</p>
        <p className="text-[0.84rem] text-ink-2">{message || `We sent a link to ${user.email}. Verifying keeps your account safe and recoverable.`}</p>
      </div>
      <div className="flex shrink-0 gap-2">
        <Button size="sm" variant="glass" loading={state === 'sending'} onClick={resend}>
          Resend email
        </Button>
        <Button size="sm" loading={state === 'checking'} onClick={check} icon={<CheckIcon size={16} />}>
          I have verified
        </Button>
      </div>
    </div>
  )
}

/** True while the person is scrolling down, so floating controls can get out of the way of content. */
function useScrollingDown(): boolean {
  const [down, setDown] = useState(false)
  useEffect(() => {
    let last = window.scrollY
    const onScroll = () => {
      const y = window.scrollY
      const delta = y - last
      if (y < 80) setDown(false)
      else if (delta > 8) setDown(true)
      else if (delta < -8) setDown(false)
      last = y
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  return down
}

function CreateFab() {
  const store = useNotesStore()
  const navigate = useNavigate()
  const inNote = !!useMatch('/notes/:noteId')
  const [open, setOpen] = useState(false)
  const newNote = async () => {
    setOpen(false)
    const note = await store.createNote()
    navigate(`/notes/${note.id}`)
  }
  const go = (to: string) => {
    setOpen(false)
    navigate(to)
  }
  const close = useCallback(() => setOpen(false), [])
  const hidden = useScrollingDown()
  return (
    <>
      <motion.button
        aria-label="Create"
        onClick={() => setOpen(true)}
        animate={{ y: hidden ? 96 : 0, opacity: hidden ? 0 : 1 }}
        whileTap={{ scale: 0.92 }}
        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
        tabIndex={hidden ? -1 : 0}
        className={cn('fixed bottom-[calc(5.25rem+var(--safe-bottom))] right-5 z-30 grid size-14 place-items-center rounded-2xl bg-accent text-accent-fg shadow-[0_8px_20px_-6px_rgb(0_0_0/0.4)] md:bottom-8 md:right-8', inNote && 'max-md:hidden')}
      >
        <PlusIcon size={26} />
      </motion.button>
      <Sheet open={open} onClose={close} title="Create">
        <ul className="flex flex-col gap-2">
          <li>
            <button onClick={newNote} className="hairline flex w-full items-center gap-3 rounded-xl p-3.5 text-left hover:border-[var(--line-strong)]">
              <span className="text-accent"><NotesIcon /></span>
              <span className="flex-1 font-medium">New note</span>
            </button>
          </li>
          <li>
            <button onClick={() => go('/tasks?add=1')} className="hairline flex w-full items-center gap-3 rounded-xl p-3.5 text-left hover:border-[var(--line-strong)]">
              <span className="text-accent"><TasksIcon /></span>
              <span className="flex-1 font-medium">New task</span>
            </button>
          </li>
          <li>
            <button onClick={() => go('/journal')} className="hairline flex w-full items-center gap-3 rounded-xl p-3.5 text-left hover:border-[var(--line-strong)]">
              <span className="text-accent"><JournalIcon /></span>
              <span className="flex-1 font-medium">Journal entry</span>
            </button>
          </li>
        </ul>
      </Sheet>
    </>
  )
}

export function SyncBadge({ className }: { className?: string }) {
  const sync = useSync()
  const { label, tone } = syncLabel(sync)
  const off = sync.status === 'offline' || sync.status === 'unavailable'
  return (
    <Pill tone={tone} className={className}>
      {off ? <CloudOffIcon size={13} /> : <CloudIcon size={13} />}
      {label}
    </Pill>
  )
}

export function AppShell() {
  const { collapsed, toggle } = useSidebarState()
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        toggle()
      }
      if (mod && e.shiftKey && e.key.toLowerCase() === 'h') {
        e.preventDefault()
        navigate('/')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggle, navigate])

  const wide = location.pathname.startsWith('/notes')
  const { user } = useAuth()
  return (
    <NotesProvider key={user?.uid} uid={user?.uid ?? 'anonymous'}>
    <div style={{ ['--sidebar-w' as string]: collapsed ? '72px' : '264px' }}>
      <Sidebar collapsed={collapsed} onToggle={toggle} />
      <main className="md:pl-[var(--sidebar-w)] md:transition-[padding] md:duration-300">
        <div className={cn('mx-auto w-full px-5 md:px-8 md:pt-8', wide ? 'max-w-none pb-4 md:pb-4' : 'max-w-[72rem] pb-36 md:px-12 md:pb-24 md:pt-12')}>
          <MobileTopBar />
          <VerifyBanner />
          {/* Enter only: an exit animation would re-render the new route inside the old one. */}
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          >
            <Outlet />
          </motion.div>
        </div>
      </main>
      <BottomNav />
      <CreateFab />
      <RemindersHost />
    </div>
    </NotesProvider>
  )
}

