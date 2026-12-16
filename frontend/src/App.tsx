import { Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from '@/components/AppShell'
import { ErrorState, Spinner } from '@/components/ui/primitives'
import { useAuth } from '@/context/auth'
import { DataProvider } from '@/context/data'
import { FocusProvider } from '@/context/focus'
import { CalendarPage } from '@/pages/CalendarPage'
import { DashboardPage } from '@/pages/DashboardPage'
import { FocusPage } from '@/pages/FocusPage'
import { HabitsPage } from '@/pages/HabitsPage'
import { SettingsPage } from '@/pages/SettingsPage'
import { TasksPage } from '@/pages/TasksPage'
import { ForgotPasswordPage, LoginPage, RegisterPage, ResetPasswordPage } from '@/pages/AuthPages'

function Protected() {
  const { user, loading, unreachable, retry } = useAuth()
  if (loading) return <div className="grid h-full place-items-center"><Spinner className="h-8 w-8" /></div>
  if (!user && unreachable) return (
    <div className="grid h-full place-items-center p-6">
      <ErrorState message="You’re offline or the server can’t be reached. Your tasks are safe — try again when you’re connected." onRetry={retry} />
    </div>
  )
  if (!user) return <Navigate to="/login" replace />
  return <DataProvider><FocusProvider><AppShell /></FocusProvider></DataProvider>
}

function PublicOnly({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()
  if (loading) return null
  return user ? <Navigate to="/" replace /> : <>{children}</>
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<PublicOnly><LoginPage /></PublicOnly>} />
      <Route path="/register" element={<PublicOnly><RegisterPage /></PublicOnly>} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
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
