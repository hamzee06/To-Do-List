import { Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from '@/components/AppShell'
import { Spinner } from '@/components/ui/primitives'
import { useAuth } from '@/context/auth'
import { DataProvider } from '@/context/data'
import { FocusProvider } from '@/context/focus'
import { CalendarPage } from '@/pages/CalendarPage'
import { DashboardPage } from '@/pages/DashboardPage'
import { FocusPage } from '@/pages/FocusPage'
import { HabitsPage } from '@/pages/HabitsPage'
import { SettingsPage } from '@/pages/SettingsPage'
import { TasksPage } from '@/pages/TasksPage'
import { ForgotPasswordPage, LoginPage, RegisterPage } from '@/pages/AuthPages'
import { firebaseConfigured } from '@/lib/firebase'
import { APP_NAME } from '@/lib/utils'

function Protected() {
  const { user, loading } = useAuth()
  if (loading) return <div className="grid h-full place-items-center"><Spinner className="h-8 w-8" /></div>
  if (!user) return <Navigate to="/login" replace />
  return <DataProvider><FocusProvider><AppShell /></FocusProvider></DataProvider>
}

function PublicOnly({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()
  if (loading) return null
  return user ? <Navigate to="/" replace /> : <>{children}</>
}

function SetupNeeded() {
  return (
    <div className="grid min-h-full place-items-center p-6">
      <div className="max-w-md rounded-2xl border bg-surface p-6 shadow-card">
        <h1 className="text-lg font-semibold">{APP_NAME} needs a Firebase project</h1>
        <p className="mt-2 text-sm text-muted">Add your Firebase web-app settings as <code>VITE_FIREBASE_*</code> environment variables (see the README, “Firebase setup”), then rebuild or restart.</p>
      </div>
    </div>
  )
}

export default function App() {
  if (!firebaseConfigured) return <SetupNeeded />
  return (
    <Routes>
      <Route path="/login" element={<PublicOnly><LoginPage /></PublicOnly>} />
      <Route path="/register" element={<PublicOnly><RegisterPage /></PublicOnly>} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route element={<Protected />}>
        <Route index element={<DashboardPage />} />
        <Route path="inbox" element={<TasksPage view="inbox" />} />
        <Route path="today" element={<TasksPage view="today" />} />
        <Route path="upcoming" element={<TasksPage view="upcoming" />} />
        <Route path="all" element={<TasksPage view="all" />} />
        <Route path="completed" element={<TasksPage view="completed" />} />
        <Route path="list/:id" element={<TasksPage view="list" />} />
        <Route path="search" element={<TasksPage view="search" />} />
        <Route path="calendar" element={<CalendarPage />} />
        <Route path="habits" element={<HabitsPage />} />
        <Route path="focus" element={<FocusPage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
