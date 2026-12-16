import { Pause, Play, RotateCcw, SkipForward, Timer } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import type { FocusStats, Task } from '@/lib/types'
import { cn } from '@/lib/utils'
import { useData } from '@/context/data'
import { modeMinutes, useFocus, type Mode } from '@/context/focus'
import { Button, Input, Label, Select } from '@/components/ui/primitives'

export const fmt = (ms: number) => {
  const s = Math.ceil(ms / 1000)
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}
const LABEL: Record<Mode, string> = { focus: 'Focus', short_break: 'Short break', long_break: 'Long break' }

export function TimerControls({ compact = false }: { compact?: boolean }) {
  const { state, remainingMs, start, pause, reset, skip, settings } = useFocus()
  const total = modeMinutes(state.mode, settings) * 60_000
  const pct = Math.min(100, Math.max(0, 100 - (remainingMs / total) * 100))
  const r = 88, c = 2 * Math.PI * r
  return (
    <div className="flex flex-col items-center gap-4">
      <div className={cn('relative', compact ? 'h-32 w-32' : 'h-56 w-56')}>
        <svg viewBox="0 0 200 200" className="h-full w-full -rotate-90" aria-hidden>
          <circle cx="100" cy="100" r={r} fill="none" stroke="var(--border)" strokeWidth="8" />
          <circle cx="100" cy="100" r={r} fill="none" stroke="var(--accent)" strokeWidth="8" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} style={{ transition: 'stroke-dashoffset 0.25s linear' }} />
        </svg>
        <div className="absolute inset-0 grid place-content-center text-center">
          <div role="timer" aria-label={`${LABEL[state.mode]} time remaining`} className={cn('font-semibold tabular-nums', compact ? 'text-2xl' : 'text-5xl')}>{fmt(remainingMs)}</div>
          <div className="text-xs text-muted">{LABEL[state.mode]}</div>
        </div>
      </div>
      <div className="flex items-center gap-2">
        {state.status === 'running'
          ? <Button onClick={pause}><Pause className="h-4 w-4" />Pause</Button>
          : <Button onClick={start}><Play className="h-4 w-4" />{state.status === 'paused' ? 'Resume' : 'Start'}</Button>}
        <Button variant="outline" size="icon" onClick={reset} aria-label="Reset timer"><RotateCcw className="h-4 w-4" /></Button>
        <Button variant="outline" size="icon" onClick={skip} aria-label="Skip to next phase"><SkipForward className="h-4 w-4" /></Button>
      </div>
    </div>
  )
}

export function FocusPage() {
  const { state, selectTask, settings, setSettings, sessionsVersion } = useFocus()
  const { version } = useData()
  const [tasks, setTasks] = useState<Task[]>([])
  const [stats, setStats] = useState<FocusStats | null>(null)
  const [history, setHistory] = useState<{ id: string; task: string | null; duration_seconds: number; completed_at: string }[]>([])

  useEffect(() => { api.get<Task[]>('/tasks/', { params: { view: 'all' } }).then((r) => setTasks(r.data)).catch(() => {}) }, [version])
  useEffect(() => {
    api.get('/focus/stats/').then((r) => setStats(r.data)).catch(() => {})
    api.get('/focus/').then((r) => setHistory(r.data.slice(0, 8))).catch(() => {})
  }, [sessionsVersion])

  const max = Math.max(1, ...(stats?.last_7_days.map((d) => d.minutes) ?? [1]))
  const num = (k: keyof typeof settings, v: string) => setSettings({ ...settings, [k]: Math.min(180, Math.max(1, Number(v) || 1)) })

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 md:px-8">
      <div className="mb-6 flex items-center gap-3"><Timer className="h-6 w-6 text-accent" /><h1 className="text-2xl font-semibold tracking-tight">Focus</h1></div>
      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-2xl border bg-surface p-6 shadow-card">
          <TimerControls />
          <div className="mt-6">
            <Label htmlFor="focus-task">Focusing on</Label>
            <Select id="focus-task" value={state.taskId ?? ''} onChange={(e) => selectTask(e.target.value || null)}>
              <option value="">No specific task</option>{tasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
            </Select>
          </div>
          <p className="mt-3 text-center text-xs text-muted">Round {(state.cycle % settings.longEvery) + 1} of {settings.longEvery}</p>
        </div>

        <div className="space-y-6">
          <div className="rounded-2xl border bg-surface p-5">
            <h2 className="mb-3 text-sm font-semibold">Today</h2>
            <div className="mb-4 grid grid-cols-2 gap-3 text-center">
              <div className="rounded-xl bg-surface-2 p-3"><p className="text-2xl font-semibold">{stats?.today_sessions ?? '–'}</p><p className="text-xs text-muted">Sessions</p></div>
              <div className="rounded-xl bg-surface-2 p-3"><p className="text-2xl font-semibold">{stats?.today_minutes ?? '–'}</p><p className="text-xs text-muted">Minutes</p></div>
            </div>
            <div className="flex h-16 items-end gap-1.5" aria-label="Focus minutes, last 7 days">
              {stats?.last_7_days.map((d) => (
                <div key={d.date} className="flex flex-1 flex-col items-center gap-1" title={`${d.date}: ${d.minutes} min`}>
                  <div className="w-full rounded-t bg-accent/70" style={{ height: `${Math.max(3, (d.minutes / max) * 100)}%` }} />
                </div>))}
            </div>
          </div>

          <div className="rounded-2xl border bg-surface p-5">
            <h2 className="mb-3 text-sm font-semibold">Durations (minutes)</h2>
            <div className="grid grid-cols-2 gap-3">
              <div><Label htmlFor="s-focus">Focus</Label><Input id="s-focus" type="number" min={1} max={180} value={settings.focus} onChange={(e) => num('focus', e.target.value)} /></div>
              <div><Label htmlFor="s-short">Short break</Label><Input id="s-short" type="number" min={1} max={180} value={settings.short} onChange={(e) => num('short', e.target.value)} /></div>
              <div><Label htmlFor="s-long">Long break</Label><Input id="s-long" type="number" min={1} max={180} value={settings.long} onChange={(e) => num('long', e.target.value)} /></div>
              <div><Label htmlFor="s-every">Long break after</Label><Input id="s-every" type="number" min={1} max={12} value={settings.longEvery} onChange={(e) => num('longEvery', e.target.value)} /></div>
            </div>
          </div>
        </div>
      </div>

      <section className="mt-6">
        <h2 className="mb-2 text-sm font-semibold">Recent sessions</h2>
        {history.length === 0 ? <p className="text-sm text-muted">No completed sessions yet. Start the timer to log your first one.</p> : (
          <ul className="divide-y rounded-xl border bg-surface">
            {history.map((h) => (
              <li key={h.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                <span className="truncate">{tasks.find((t) => t.id === h.task)?.title ?? (h.task ? 'Task' : 'Focus session')}</span>
                <span className="shrink-0 text-muted">{Math.round(h.duration_seconds / 60)} min · {new Date(h.completed_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>
              </li>))}
          </ul>)}
      </section>
    </div>
  )
}
