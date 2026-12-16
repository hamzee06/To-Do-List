import { Calendar, Inbox, Menu, Plus, Search, Sun, Timer } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { useAuth } from '@/context/auth'
import { useData } from '@/context/data'
import { useTheme } from '@/context/theme'
import { Modal } from '@/components/ui/modal'
import { QuickAdd } from './QuickAdd'
import { ReminderWatcher } from './ReminderWatcher'
import { Sidebar } from './Sidebar'
import { TaskDetailPanel } from './TaskDetailPanel'

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null
  return !!el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable)
}

export function AppShell() {
  const { user } = useAuth()
  const { selectedTaskId, openTask, quickAddOpen, setQuickAddOpen } = useData()
  const { setTheme } = useTheme()
  const navigate = useNavigate()
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('tf_collapsed') === '1')
  const [drawer, setDrawer] = useState(false)
  const [q, setQ] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => { if (user) setTheme(user.profile.theme) }, [user?.profile.theme]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { localStorage.setItem('tf_collapsed', collapsed ? '1' : '0') }, [collapsed])

  // Keyboard shortcuts — ignored while typing in a field or when a modifier is held.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { if (selectedTaskId && !document.querySelector('[role=dialog]')) openTask(null); return }
      if (typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
      const k = e.key.toLowerCase()
      if (k === 'q') { e.preventDefault(); setQuickAddOpen(true) }
      else if (k === '/') { e.preventDefault(); searchRef.current?.focus() }
      else if (k === 't') navigate('/today')
      else if (k === 'i') navigate('/inbox')
      else if (k === 'c') navigate('/calendar')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navigate, openTask, selectedTaskId, setQuickAddOpen])

  const bottom = [
    { to: '/inbox', icon: Inbox, label: 'Inbox' }, { to: '/today', icon: Sun, label: 'Today' },
    { to: '/calendar', icon: Calendar, label: 'Calendar' }, { to: '/focus', icon: Timer, label: 'Focus' },
  ]

  return (
    <div className="flex h-full overflow-hidden">
      <div className="hidden md:block"><Sidebar collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} /></div>

      {drawer && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDrawer(false)} />
          <div className="relative h-full w-[250px] animate-slide-in"><Sidebar collapsed={false} onNavigate={() => setDrawer(false)} /></div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b bg-surface px-3 md:px-6">
          <button className="rounded-md p-2 text-muted hover:bg-surface-2 md:hidden" onClick={() => setDrawer(true)} aria-label="Open menu"><Menu className="h-5 w-5" /></button>
          <form className="relative max-w-md flex-1" onSubmit={(e) => { e.preventDefault(); if (q.trim()) navigate(`/search?q=${encodeURIComponent(q.trim())}`) }} role="search">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tasks  ( / )" aria-label="Search tasks"
              className="h-9 w-full rounded-lg border bg-bg pl-9 pr-3 text-sm placeholder:text-muted" />
          </form>
          <button onClick={() => setQuickAddOpen(true)} aria-label="Quick add task (Q)" className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3 text-sm font-medium text-accent-fg hover:opacity-90">
            <Plus className="h-4 w-4" /><span className="hidden sm:inline">New task</span>
          </button>
        </header>

        <div className="flex min-h-0 flex-1">
          <main className="min-w-0 flex-1 overflow-y-auto pb-20 md:pb-0"><Outlet /></main>
          {selectedTaskId && (
            <aside aria-label="Task details" className={cn('border-l bg-surface', 'fixed inset-0 z-30 md:static md:z-auto md:w-[380px] md:shrink-0 lg:w-[420px]')}>
              <TaskDetailPanel key={selectedTaskId} taskId={selectedTaskId} />
            </aside>
          )}
        </div>

        <nav className="fixed inset-x-0 bottom-0 z-20 flex border-t bg-surface md:hidden" aria-label="Mobile">
          {bottom.map(({ to, icon: Icon, label }) => (
            <NavLink key={to} to={to} className={({ isActive }) => cn('flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px]', isActive ? 'text-accent' : 'text-muted')}>
              <Icon className="h-5 w-5" />{label}
            </NavLink>
          ))}
        </nav>
      </div>

      <Modal open={quickAddOpen} onOpenChange={setQuickAddOpen} title="Quick add task">
        <QuickAdd autoFocus onDone={() => setQuickAddOpen(false)} />
        <p className="mt-3 text-xs text-muted">Tip: press Ctrl/Cmd + Enter to save.</p>
      </Modal>
      <ReminderWatcher />
    </div>
  )
}
