import { LayoutGroup, motion } from 'framer-motion'
import { useCallback, useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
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
          'relative flex h-11 items-center gap-3.5 rounded-2xl px-3.5 text-[0.95rem] font-medium transition-colors',
          collapsed && 'justify-center px-0',
          isActive ? 'text-ink' : 'text-ink-2 hover:text-ink hover:bg-accent-soft',
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive && (
            <motion.span
              layoutId="sidebar-active"
              className="absolute inset-0 -z-0 rounded-2xl bg-accent-soft ring-1 ring-[var(--accent-line)]"
              transition={{ type: 'spring', stiffness: 420, damping: 36 }}
            />
          )}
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
      className="glass fixed inset-y-3 left-3 z-30 hidden flex-col rounded-[2rem] p-3 transition-[width] duration-300 ease-out md:flex"
      style={{ width: collapsed ? 76 : 256 }}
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
            className={cn('flex h-11 items-center gap-3.5 rounded-2xl px-3.5 text-[0.95rem] font-medium text-ink-2 transition-colors hover:bg-accent-soft hover:text-ink', collapsed && 'justify-center px-0')}
          >
            <SidebarIcon />
            {!collapsed && <span>Collapse</span>}
          </button>
          <div className={cn('mt-1 flex items-center gap-3 rounded-2xl p-2', collapsed && 'justify-center')}>
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-sm font-semibold text-accent-fg">{initial}</span>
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
  return (
    <nav
      aria-label="Primary"
      className="glass-strong fixed inset-x-3 bottom-[calc(0.75rem+var(--safe-bottom))] z-30 rounded-[1.9rem] p-1.5 md:hidden"
    >
      <LayoutGroup id="bottom">
        <ul className="grid grid-cols-5">
          {BOTTOM_NAV.map((item) => (
            <li key={item.to}>
              <NavLink to={item.to} end={item.end} className="relative flex h-14 flex-col items-center justify-center gap-0.5 rounded-[1.4rem]">
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <motion.span
                        layoutId="bottom-active"
                        className="absolute inset-0 rounded-[1.4rem] bg-accent-soft ring-1 ring-[var(--accent-line)]"
                        transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                      />
                    )}
                    <span className={cn('relative transition-colors', isActive ? 'text-accent' : 'text-ink-2')}>{item.icon}</span>
                    <span className={cn('relative text-[0.66rem] font-medium', isActive ? 'text-ink' : 'text-ink-3')}>{item.label}</span>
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
  return (
    <header className="flex items-center justify-between pb-2 pt-[calc(0.75rem+var(--safe-top))] md:hidden">
      <Wordmark size={32} />
      <div className="flex items-center gap-0.5">
        <span title={online ? 'Online' : 'Offline'} className={cn('mr-1.5 size-2 rounded-full', online ? 'bg-ok' : 'bg-warn')} />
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
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'checking' | 'error'>('idle')
  const [message, setMessage] = useState('')

  if (!user || user.emailVerified || !user.providerIds.includes('password')) return null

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
    <div className="glass mb-5 flex flex-col gap-3 rounded-3xl p-4 sm:flex-row sm:items-center sm:justify-between" role="status">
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

const CREATE_OPTIONS = [
  { label: 'New note', icon: <NotesIcon />, milestone: 2 },
  { label: 'New task', icon: <TasksIcon />, milestone: 4 },
  { label: 'Journal entry', icon: <JournalIcon />, milestone: 4 },
]

function CreateFab() {
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  return (
    <>
      <motion.button
        aria-label="Create"
        onClick={() => setOpen(true)}
        whileTap={{ scale: 0.92 }}
        whileHover={{ scale: 1.05 }}
        transition={{ type: 'spring', stiffness: 420, damping: 24 }}
        className="fixed bottom-[calc(6.4rem+var(--safe-bottom))] right-5 z-30 grid size-14 place-items-center rounded-full bg-accent text-accent-fg shadow-[0_14px_34px_-8px_var(--accent)] md:bottom-8 md:right-8 md:size-[3.7rem]"
      >
        <PlusIcon size={26} />
      </motion.button>
      <Sheet open={open} onClose={close} title="Create">
        <p className="mb-3 text-[0.88rem] text-ink-2">Creation tools arrive with their modules. Here is what is coming.</p>
        <ul className="flex flex-col gap-2">
          {CREATE_OPTIONS.map((o) => (
            <li key={o.label} className="hairline flex items-center gap-3 rounded-2xl p-3.5 opacity-80">
              <span className="grid size-10 place-items-center rounded-xl bg-accent-soft text-accent">{o.icon}</span>
              <span className="flex-1 font-medium">{o.label}</span>
              <Pill>Milestone {o.milestone}</Pill>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  )
}

export function SyncBadge({ className }: { className?: string }) {
  const online = useOnline()
  return (
    <Pill tone={online ? 'ok' : 'warn'} className={className}>
      {online ? <CloudIcon size={13} /> : <CloudOffIcon size={13} />}
      {online ? 'Online' : 'Offline'}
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

  return (
    <div style={{ ['--sidebar-w' as string]: collapsed ? '100px' : '280px' }}>
      <div className="aurora" aria-hidden />
      <Sidebar collapsed={collapsed} onToggle={toggle} />
      <main className="md:pl-[var(--sidebar-w)] md:transition-[padding] md:duration-300">
        <div className="mx-auto w-full max-w-[72rem] px-5 pb-40 md:px-10 md:pb-24 md:pt-10">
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
    </div>
  )
}

