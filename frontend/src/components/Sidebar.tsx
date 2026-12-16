import { Calendar, CheckCircle2, ChevronsLeft, ChevronsRight, CalendarClock, Inbox, LayoutDashboard, ListTodo, LogOut, Plus, Repeat2, Settings, Sun, Timer } from 'lucide-react'
import { useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { api, errorMessage } from '@/lib/api'
import { APP_NAME, cn } from '@/lib/utils'
import { useAuth } from '@/context/auth'
import { useData } from '@/context/data'
import { useToast } from '@/context/toast'
import { ListFormModal } from './ListFormModal'

function Item({ to, icon, label, count, collapsed, onNavigate, accent, dragProps }: {
  to: string; icon: React.ReactNode; label: string; count?: number; collapsed: boolean; onNavigate?: () => void; accent?: string
  dragProps?: React.HTMLAttributes<HTMLElement>
}) {
  return (
    <NavLink
      to={to} onClick={onNavigate} title={collapsed ? label : undefined} {...dragProps}
      className={({ isActive }) => cn('flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors',
        isActive ? 'bg-accent/10 font-medium text-accent' : 'text-muted hover:bg-surface-2 hover:text-fg', collapsed && 'justify-center px-0')}
    >
      <span className="shrink-0" style={accent ? { color: accent } : undefined}>{icon}</span>
      {!collapsed && <span className="flex-1 truncate">{label}</span>}
      {!collapsed && count !== undefined && count > 0 && <span className="text-xs tabular-nums text-muted">{count}</span>}
    </NavLink>
  )
}

export function Sidebar({ collapsed, onToggle, onNavigate }: { collapsed: boolean; onToggle?: () => void; onNavigate?: () => void }) {
  const { lists, counts, bump } = useData()
  const { user, logout } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [newList, setNewList] = useState(false)
  const [dragId, setDragId] = useState<string | null>(null)
  const ic = 'h-[18px] w-[18px]'

  const dropOn = async (targetId: string) => {
    if (!dragId || dragId === targetId) return
    const ids = lists.map((l) => l.id).filter((i) => i !== dragId)
    ids.splice(ids.indexOf(targetId), 0, dragId)
    setDragId(null)
    try { await api.post('/lists/reorder/', { ids }); bump() } catch (e) { toast(errorMessage(e), 'error') }
  }

  const heading = (t: string) => !collapsed && <p className="px-3 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wider text-muted">{t}</p>

  return (
    <aside className={cn('flex h-full flex-col border-r bg-surface transition-[width] duration-200', collapsed ? 'w-16' : 'w-[250px]')}>
      <div className={cn('flex h-14 items-center gap-2 px-4', collapsed && 'justify-center px-0')}>
        <div className="grid h-8 w-8 place-items-center rounded-lg bg-accent text-accent-fg"><CheckCircle2 className="h-5 w-5" /></div>
        {!collapsed && <span className="flex-1 text-base font-semibold tracking-tight">{APP_NAME}</span>}
        {onToggle && !collapsed && <button onClick={onToggle} aria-label="Collapse sidebar" className="rounded-md p-1 text-muted hover:bg-surface-2"><ChevronsLeft className="h-4 w-4" /></button>}
      </div>
      {onToggle && collapsed && <button onClick={onToggle} aria-label="Expand sidebar" className="mx-auto mb-1 rounded-md p-1 text-muted hover:bg-surface-2"><ChevronsRight className="h-4 w-4" /></button>}

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-2" aria-label="Main">
        <Item to="/" icon={<LayoutDashboard className={ic} />} label="Dashboard" collapsed={collapsed} onNavigate={onNavigate} />
        {heading('Tasks')}
        <Item to="/inbox" icon={<Inbox className={ic} />} label="Inbox" count={counts?.inbox} collapsed={collapsed} onNavigate={onNavigate} />
        <Item to="/today" icon={<Sun className={ic} />} label="Today" count={counts?.today} collapsed={collapsed} onNavigate={onNavigate} />
        <Item to="/upcoming" icon={<CalendarClock className={ic} />} label="Upcoming" count={counts?.upcoming} collapsed={collapsed} onNavigate={onNavigate} />
        <Item to="/all" icon={<ListTodo className={ic} />} label="All Tasks" count={counts?.all} collapsed={collapsed} onNavigate={onNavigate} />
        <Item to="/completed" icon={<CheckCircle2 className={ic} />} label="Completed" collapsed={collapsed} onNavigate={onNavigate} />
        {heading('Plan')}
        <Item to="/calendar" icon={<Calendar className={ic} />} label="Calendar" collapsed={collapsed} onNavigate={onNavigate} />
        <Item to="/habits" icon={<Repeat2 className={ic} />} label="Habits" collapsed={collapsed} onNavigate={onNavigate} />
        <Item to="/focus" icon={<Timer className={ic} />} label="Focus" collapsed={collapsed} onNavigate={onNavigate} />

        {!collapsed ? (
          <div className="flex items-center justify-between px-3 pb-1 pt-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">My Lists</p>
            <button onClick={() => setNewList(true)} aria-label="New list" className="rounded-md p-0.5 text-muted hover:bg-surface-2 hover:text-fg"><Plus className="h-4 w-4" /></button>
          </div>
        ) : <button onClick={() => setNewList(true)} aria-label="New list" className="mx-auto mt-3 block rounded-md p-1 text-muted hover:bg-surface-2"><Plus className="h-4 w-4" /></button>}
        {lists.length === 0 && !collapsed && <p className="px-3 py-1 text-xs text-muted">No lists yet. Create one with +.</p>}
        {lists.map((l) => (
          <Item key={l.id} to={`/list/${l.id}`} label={l.name} count={counts?.lists[l.id]} collapsed={collapsed} onNavigate={onNavigate}
            icon={<span className="block h-2.5 w-2.5 rounded-full" style={{ background: l.color }} />}
            dragProps={{ draggable: true, onDragStart: () => setDragId(l.id), onDragOver: (e) => e.preventDefault(), onDrop: () => void dropOn(l.id), onDragEnd: () => setDragId(null) }} />
        ))}
      </nav>

      <div className="space-y-0.5 border-t p-2">
        <Item to="/settings" icon={<Settings className={ic} />} label="Settings" collapsed={collapsed} onNavigate={onNavigate} />
        <div className={cn('flex items-center gap-2 rounded-lg px-2 py-2', collapsed && 'justify-center px-0')}>
          <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent/15 text-sm font-semibold uppercase text-accent" aria-hidden>
            {(user?.first_name || user?.email || '?')[0]}
          </div>
          {!collapsed && (
            <>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{user?.first_name || 'Account'}</p>
                <p className="truncate text-xs text-muted">{user?.email}</p>
              </div>
              <button onClick={async () => { await logout(); navigate('/login') }} aria-label="Log out" className="rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-danger"><LogOut className="h-4 w-4" /></button>
            </>
          )}
        </div>
      </div>
      <ListFormModal open={newList} onClose={() => setNewList(false)} />
    </aside>
  )
}
