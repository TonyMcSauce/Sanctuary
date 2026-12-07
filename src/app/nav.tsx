import type { ReactNode } from 'react'
import { HomeIcon, JournalIcon, LibraryIcon, NotesIcon, SettingsIcon, TasksIcon, VaultIcon } from '@/ui/icons'

export interface NavItem {
  to: string
  label: string
  icon: ReactNode
  end?: boolean
}

export const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Home', icon: <HomeIcon />, end: true },
  { to: '/notes', label: 'Notes', icon: <NotesIcon /> },
  { to: '/tasks', label: 'Tasks', icon: <TasksIcon /> },
  { to: '/journal', label: 'Journal', icon: <JournalIcon /> },
  { to: '/vault', label: 'Vault', icon: <VaultIcon /> },
  { to: '/library', label: 'Library', icon: <LibraryIcon /> },
]

export const SETTINGS_ITEM: NavItem = { to: '/settings', label: 'Settings', icon: <SettingsIcon /> }

/** The five destinations on the phone bottom bar. Library and Settings live in the top bar. */
export const BOTTOM_NAV = NAV_ITEMS.filter((i) => ['/', '/notes', '/tasks', '/journal', '/vault'].includes(i.to))
