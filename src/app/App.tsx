import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { ActionPage } from '@/modules/auth/ActionPage'
import { LoginPage, ResetPage, SignupPage } from '@/modules/auth/AuthPages'
import { SettingsPage } from '@/modules/settings/SettingsPage'
import { NotConfiguredScreen } from '@/modules/auth/NotConfigured'
import { HomePage } from '@/modules/home/HomePage'
import { JournalPage } from '@/modules/journal/JournalPage'
import { LibraryPage } from '@/modules/library/LibraryPage'
import { TasksPage } from '@/modules/tasks/TasksPage'
import { VaultPage } from '@/modules/vault/VaultPage'
import { authService } from '@/services/auth'
import { AppShell } from './AppShell'
import { PublicOnly, RequireAuth } from './guards'


const NotesModule = lazy(() => import('@/modules/notes/NotesModule'))

export function App() {
  if (!authService.isConfigured) return <NotConfiguredScreen />

  return (
    <Routes>
      {/* Email links work whether or not the person is signed in. */}
      <Route path="/auth/action" element={<ActionPage />} />
      <Route element={<PublicOnly />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/reset" element={<ResetPage />} />
      </Route>
      <Route element={<RequireAuth />}>
        <Route element={<AppShell />}>
          <Route index element={<HomePage />} />
          <Route path="notes/*" element={<Suspense fallback={<div className="skeleton h-64 rounded-2xl" />}><NotesModule /></Suspense>} />
          <Route path="tasks" element={<TasksPage />} />
          <Route path="journal" element={<JournalPage />} />
          <Route path="vault" element={<VaultPage />} />
          <Route path="library" element={<LibraryPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
