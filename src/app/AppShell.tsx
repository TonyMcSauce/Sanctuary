import { LayoutGroup, motion } from 'framer-motion'
import { useCallback, useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useMatch, useNavigate } from 'react-router-dom'
import { Ambient, Button, LogoMark, Pill, Sheet, Wordmark, cn, springLens } from '@/ui'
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
          'relative flex h-11 items-center gap-3.5 rounded-2xl px-3.5 text-[0.93rem] font-medium transition-colors duration-200',
          collapsed && 'justify-center px-0',
          isActive ? 'text-ink' : 'text-ink-2 hover:text-ink',
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive && <motion.span layoutId="side-lens" aria-hidden className="lens absolute inset-0" transition={springLens} />}
          <span className={cn('relative z-10 transition-colors duration-200', isActive && 'text-accent')}>{item.icon}</span>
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
      className="lg fixed bottom-3 left-3 top-3 z-30 hidden flex-col rounded-[2rem] p-3 transition-[width] duration-500 ease-[var(--ease-out)] md:flex"
      style={{ width: collapsed ? 76 : 252 }}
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
        <div className="flex flex-col gap-1 border-t border-[var(--line)] pt-3">
          <SidebarLink item={SETTINGS_ITEM} collapsed={collapsed} />
          <button
            onClick={onToggle}
            title={`${collapsed ? 'Expand' : 'Collapse'} sidebar (Ctrl or Cmd + B)`}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={cn('flex h-11 items-center gap-3.5 rounded-2xl px-3.5 text-[0.93rem] font-medium text-ink-2 transition-colors hover:bg-[var(--line)] hover:text-ink', collapsed && 'justify-center px-0')}
          >
            <SidebarIcon />
            {!collapsed && <span>Collapse</span>}
          </button>
          <div className={cn('mt-1 flex items-center gap-3 rounded-2xl p-2', collapsed && 'justify-center')}>
            <span className="btn-accent grid size-9 shrink-0 place-items-center rounded-full text-sm font-semibold text-accent-fg">{initial}</span>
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

const isTypingTarget = (el: Element | null) =>
  !!el && (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit', 'range', 'color', 'file'].includes(el.type)) || (el instanceof HTMLElement && el.isContentEditable))

/** True while a text field is focused. On a phone the keyboard is then open and the floating bars would sit on top of the text. */
function useTyping(): boolean {
  const [typing, setTyping] = useState(false)
  useEffect(() => {
    let timer: number | undefined
    // Moving between two fields fires focusout then focusin, so look again after the dust settles.
    const check = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setTyping(isTypingTarget(document.activeElement)), 60)
    }
    document.addEventListener('focusin', check)
    document.addEventListener('focusout', check)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('focusin', check)
      document.removeEventListener('focusout', check)
    }
  }, [])
  return typing
}

function BottomNav({ typing }: { typing: boolean }) {
  if (useMatch('/notes/:noteId')) return null
  if (typing) return null
  return (
    <nav aria-label="Primary" className="lg tab-bar fixed inset-x-3 bottom-[calc(0.75rem+var(--safe-bottom))] z-30 mx-auto max-w-md rounded-full p-1.5 md:hidden">
      <LayoutGroup id="bottom">
        <ul className="grid grid-cols-5 gap-0.5">
          {BOTTOM_NAV.map((item) => (
            <li key={item.to}>
              <NavLink to={item.to} end={item.end} className="relative flex h-14 flex-col items-center justify-center gap-0.5 rounded-full">
                {({ isActive }) => (
                  <>
                    {isActive && <motion.span layoutId="bottom-lens" aria-hidden className="lens absolute inset-0" transition={springLens} />}
                    <span className={cn('relative transition-colors duration-200', isActive ? 'text-accent' : 'text-ink-3')}>{item.icon}</span>
                    <span className={cn('relative text-[0.64rem] font-medium transition-colors duration-200', isActive ? 'text-ink' : 'text-ink-3')}>{item.label}</span>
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

function CreateFab({ typing }: { typing: boolean }) {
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
        whileTap={{ scale: 0.9 }}
        whileHover={{ scale: 1.06 }}
        transition={{ type: 'spring', stiffness: 420, damping: 28 }}
        tabIndex={hidden ? -1 : 0}
        aria-hidden={hidden || undefined}
        // While hidden it slides over the bottom tabs. It must not catch taps meant for them.
        className={cn(hidden && 'pointer-events-none', 'btn-accent fixed bottom-[calc(6.4rem+var(--safe-bottom))] right-5 z-30 grid size-14 place-items-center rounded-full text-accent-fg md:bottom-8 md:right-8', (inNote || typing) && 'max-md:hidden')}
      >
        <PlusIcon size={26} />
      </motion.button>
      <Sheet open={open} onClose={close} title="Create">
        <ul className="flex flex-col gap-2">
          <li>
            <button onClick={newNote} className="glass flex w-full items-center gap-3.5 rounded-2xl p-3 text-left transition-transform duration-200 active:scale-[0.98]">
              <span className="grid size-10 place-items-center rounded-xl bg-accent-soft text-accent"><NotesIcon /></span>
              <span className="flex-1 font-medium">New note</span>
            </button>
          </li>
          <li>
            <button onClick={() => go('/tasks?add=1')} className="glass flex w-full items-center gap-3.5 rounded-2xl p-3 text-left transition-transform duration-200 active:scale-[0.98]">
              <span className="grid size-10 place-items-center rounded-xl bg-accent-soft text-accent"><TasksIcon /></span>
              <span className="flex-1 font-medium">New task</span>
            </button>
          </li>
          <li>
            <button onClick={() => go('/journal')} className="glass flex w-full items-center gap-3.5 rounded-2xl p-3 text-left transition-transform duration-200 active:scale-[0.98]">
              <span className="grid size-10 place-items-center rounded-xl bg-accent-soft text-accent"><JournalIcon /></span>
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
  const typing = useTyping()
  const { user } = useAuth()
  return (
    <NotesProvider key={user?.uid} uid={user?.uid ?? 'anonymous'}>
    <div style={{ ['--sidebar-w' as string]: collapsed ? '88px' : '264px' }}>
      <Ambient />
      <Sidebar collapsed={collapsed} onToggle={toggle} />
      <main className="md:pl-[var(--sidebar-w)] md:transition-[padding] md:duration-500 md:ease-[var(--ease-out)]">
        <div className={cn('mx-auto w-full px-5 md:px-8 md:pt-8', wide ? 'max-w-none pb-4 md:pb-4' : 'max-w-[72rem] pb-36 md:px-12 md:pb-24 md:pt-12')}>
          <MobileTopBar />
          <VerifyBanner />
          {/* Enter only: an exit animation would re-render the new route inside the old one. */}
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 32 }}
          >
            <Outlet />
          </motion.div>
        </div>
      </main>
      <BottomNav typing={typing} />
      <CreateFab typing={typing} />
      <RemindersHost />
    </div>
    </NotesProvider>
  )
}

