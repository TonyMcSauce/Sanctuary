import { Suspense, lazy } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { ActionPage } from '@/modules/auth/ActionPage'
import { LoginPage, ResetPage, SignupPage } from '@/modules/auth/AuthPages'
import { NotConfiguredScreen } from '@/modules/auth/NotConfigured'
import { HomePage } from '@/modules/home/HomePage'
import { JournalPage } from '@/modules/journal/JournalPage'
import { LibraryPage } from '@/modules/library/LibraryPage'
import { NotesPage } from '@/modules/notes/NotesPage'
import { TasksPage } from '@/modules/tasks/TasksPage'
import { VaultPage } from '@/modules/vault/VaultPage'
import { authService } from '@/services/auth'
import { AppShell } from './AppShell'
import { PublicOnly, RequireAuth, Splash } from './guards'

// Settings pulls in the database client, so it loads on demand and keeps first paint light.
const SettingsPage = lazy(() => import('@/modules/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })))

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
          <Route path="notes" element={<NotesPage />} />
          <Route path="tasks" element={<TasksPage />} />
          <Route path="journal" element={<JournalPage />} />
          <Route path="vault" element={<VaultPage />} />
          <Route path="library" element={<LibraryPage />} />
          <Route path="settings" element={<Suspense fallback={<Splash />}><SettingsPage /></Suspense>} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
