import { AlertCircle, Check, CheckCircle2, Flame, ListTodo } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, errorMessage } from '@/lib/api'
import type { Dashboard } from '@/lib/types'
import { cn } from '@/lib/utils'
import { useAuth } from '@/context/auth'
import { useData } from '@/context/data'
import { useToast } from '@/context/toast'
import { TaskRow } from '@/components/TaskRow'
import { ErrorState, Spinner } from '@/components/ui/primitives'
import { TimerControls } from './FocusPage'

function Stat({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: number | string; tone?: string }) {
  return (
    <div className="rounded-2xl border bg-surface p-4 shadow-card">
      <div className={cn('mb-2 text-muted', tone)}>{icon}</div>
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
      <p className="text-xs text-muted">{label}</p>
    </div>
  )
}

export function DashboardPage() {
  const { user } = useAuth()
  const { version, today } = useData()
  const toast = useToast()
  const [data, setData] = useState<Dashboard | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    api.get<Dashboard>('/dashboard/').then((r) => { setData(r.data); setError(null) }).catch((e) => setError(errorMessage(e, 'Could not load dashboard.')))
  }, [version, tick])

  const toggleHabit = async (id: string) => {
    try { await api.post(`/habits/${id}/toggle/`, {}); setTick((t) => t + 1) } catch (e) { toast(errorMessage(e), 'error') }
  }

  if (error) return <ErrorState message={error} onRetry={() => setTick((t) => t + 1)} />
  if (!data) return <div className="grid place-items-center py-24"><Spinner /></div>

  const hour = new Date().getHours()
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 md:px-8">
      <h1 className="text-2xl font-semibold tracking-tight">{greet}{user?.first_name ? `, ${user.first_name}` : ''}</h1>
      <p className="mb-6 text-sm text-muted">{new Date(today + 'T00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p>

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat icon={<CheckCircle2 className="h-5 w-5 text-success" />} label="Completed today" value={data.completed_today} />
        <Stat icon={<ListTodo className="h-5 w-5" />} label="Pending" value={data.pending} />
        <Stat icon={<AlertCircle className={cn('h-5 w-5', data.overdue && 'text-danger')} />} label="Overdue" value={data.overdue} />
        <Stat icon={<Flame className="h-5 w-5 text-orange-500" />} label="Focus minutes today" value={data.focus_minutes_today} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="lg:col-span-2">
          <div className="mb-2 flex items-center justify-between"><h2 className="text-sm font-semibold">Upcoming deadlines</h2><Link to="/upcoming" className="text-xs text-accent hover:underline">View all</Link></div>
          {data.upcoming.length === 0 ? <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted">No upcoming deadlines. <Link to="/all" className="text-accent hover:underline">See all tasks</Link></p>
            : <div className="rounded-xl border bg-surface p-1">{data.upcoming.map((t) => <TaskRow key={t.id} task={t} />)}</div>}

          <div className="mb-2 mt-6 flex items-center justify-between"><h2 className="text-sm font-semibold">Today’s habits</h2><Link to="/habits" className="text-xs text-accent hover:underline">Manage</Link></div>
          {data.habits.length === 0 ? <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted">No habits yet. <Link to="/habits" className="text-accent hover:underline">Create one</Link></p>
            : <ul className="divide-y rounded-xl border bg-surface">{data.habits.map((h) => (
              <li key={h.id} className="flex items-center gap-3 px-4 py-2.5">
                <button onClick={() => void toggleHabit(h.id)} aria-pressed={h.done_today} aria-label={`${h.done_today ? 'Undo' : 'Check in'} ${h.name}`}
                  className="grid h-6 w-6 place-items-center rounded-full border-2 text-white" style={{ borderColor: h.color, background: h.done_today ? h.color : undefined }}>{h.done_today && <Check className="h-3.5 w-3.5" />}</button>
                <span className={cn('flex-1 text-sm', h.done_today && 'text-muted line-through')}>{h.name}</span>
                <span className="flex items-center gap-1 text-xs text-muted"><Flame className="h-3.5 w-3.5" />{h.streak}</span>
              </li>))}</ul>}
        </section>

        <section>
          <h2 className="mb-2 text-sm font-semibold">Quick focus</h2>
          <div className="rounded-2xl border bg-surface p-5 shadow-card"><TimerControls compact /></div>
          <p className="mt-2 text-center text-xs text-muted">{data.focus_sessions_today} session{data.focus_sessions_today === 1 ? '' : 's'} today</p>
        </section>
      </div>
    </div>
  )
}
