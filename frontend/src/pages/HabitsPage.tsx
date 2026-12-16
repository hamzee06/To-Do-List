import { Check, Flame, Pencil, Plus, Repeat2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { api, errorMessage } from '@/lib/api'
import { WEEKDAYS } from '@/lib/dates'
import type { Habit } from '@/lib/types'
import { cn } from '@/lib/utils'
import { useData } from '@/context/data'
import { useToast } from '@/context/toast'
import { Button, EmptyState, ErrorState, FieldError, Input, Label, Select, Spinner } from '@/components/ui/primitives'
import { Modal } from '@/components/ui/modal'
import { LIST_COLORS } from '@/components/ListFormModal'

export function useHabits() {
  const { today } = useData()
  const [habits, setHabits] = useState<Habit[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(async () => {
    try { setHabits((await api.get<Habit[]>('/habits/')).data); setError(null) }
    catch (e) { setError(errorMessage(e, 'Could not load habits.')) } finally { setLoading(false) }
  }, [])
  useEffect(() => { void load() }, [load, today])
  const toggle = async (id: string, date?: string) => {
    const { data } = await api.post<Habit>(`/habits/${id}/toggle/`, date ? { date } : {})
    setHabits((hs) => hs.map((h) => (h.id === id ? data : h)))
  }
  return { habits, loading, error, load, toggle }
}

function HabitForm({ open, onClose, habit, onSaved }: { open: boolean; onClose: () => void; habit?: Habit; onSaved: () => void }) {
  const toast = useToast()
  const [name, setName] = useState('')
  const [frequency, setFrequency] = useState<'daily' | 'weekly'>('daily')
  const [target, setTarget] = useState(3)
  const [color, setColor] = useState(LIST_COLORS[4])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!open) return
    setName(habit?.name ?? ''); setFrequency(habit?.frequency ?? 'daily'); setTarget(habit?.weekly_target ?? 3)
    setColor(habit?.color ?? LIST_COLORS[4]); setError('')
  }, [open, habit])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) { setError('Give your habit a name.'); return }
    setBusy(true)
    const body = { name: name.trim(), frequency, color, weekly_target: frequency === 'weekly' ? target : 1 }
    try {
      if (habit) await api.patch(`/habits/${habit.id}/`, body); else await api.post('/habits/', body)
      onSaved(); onClose()
    } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }
  const remove = async () => {
    if (!habit || !confirm(`Delete "${habit.name}" and its history?`)) return
    try { await api.delete(`/habits/${habit.id}/`); onSaved(); onClose() } catch (err) { toast(errorMessage(err), 'error') }
  }

  return (
    <Modal open={open} onOpenChange={(o) => !o && onClose()} title={habit ? 'Edit habit' : 'New habit'}>
      <form onSubmit={submit} className="space-y-4">
        <div><Label htmlFor="hname">Name</Label><Input id="hname" value={name} onChange={(e) => { setName(e.target.value); setError('') }} placeholder="e.g. Read 20 minutes" maxLength={120} autoFocus /><FieldError message={error} /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><Label htmlFor="freq">Frequency</Label>
            <Select id="freq" value={frequency} onChange={(e) => setFrequency(e.target.value as 'daily' | 'weekly')}><option value="daily">Every day</option><option value="weekly">Weekly</option></Select></div>
          {frequency === 'weekly' && <div><Label htmlFor="target">Times per week</Label>
            <Select id="target" value={target} onChange={(e) => setTarget(Number(e.target.value))}>{[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n}>{n}</option>)}</Select></div>}
        </div>
        <div><Label>Color</Label><div className="flex flex-wrap gap-2">{LIST_COLORS.map((c) => (
          <button type="button" key={c} onClick={() => setColor(c)} aria-label={`Color ${c}`} aria-pressed={color === c} className={cn('h-7 w-7 rounded-full ring-offset-2 ring-offset-surface', color === c && 'ring-2 ring-fg')} style={{ background: c }} />))}</div></div>
        <div className="flex items-center justify-between">
          {habit ? <Button type="button" variant="ghost" className="text-danger" onClick={remove}>Delete</Button> : <span />}
          <Button type="submit" loading={busy}>{habit ? 'Save' : 'Create habit'}</Button>
        </div>
      </form>
    </Modal>
  )
}

export function HabitsPage() {
  const { today } = useData()
  const toast = useToast()
  const { habits, loading, error, load, toggle } = useHabits()
  const [editing, setEditing] = useState<Habit | 'new' | null>(null)

  const doToggle = async (id: string, date?: string) => { try { await toggle(id, date) } catch (e) { toast(errorMessage(e), 'error') } }

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 md:px-8">
      <div className="mb-5 flex items-center gap-3">
        <Repeat2 className="h-6 w-6 text-accent" /><h1 className="flex-1 text-2xl font-semibold tracking-tight">Habits</h1>
        <Button onClick={() => setEditing('new')}><Plus className="h-4 w-4" />New habit</Button>
      </div>
      {loading ? <div className="grid place-items-center py-16"><Spinner /></div> : error ? <ErrorState message={error} onRetry={load} />
        : habits.length === 0 ? <EmptyState icon={<Repeat2 className="h-6 w-6" />} title="No habits yet" hint="Build a streak: exercise, read, drink water, learn to code." />
        : <ul className="space-y-3">{habits.map((h) => (
          <li key={h.id} className="rounded-2xl border bg-surface p-4 shadow-card animate-fade-in">
            <div className="flex items-center gap-3">
              <button onClick={() => void doToggle(h.id)} aria-pressed={h.done_today} aria-label={`${h.done_today ? 'Undo' : 'Check in'} ${h.name} today`}
                className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-full border-2 transition-colors', h.done_today ? 'text-white' : 'hover:bg-surface-2')}
                style={{ borderColor: h.color, background: h.done_today ? h.color : undefined }}><Check className="h-5 w-5" /></button>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{h.name}</p>
                <p className="text-xs text-muted">{h.frequency === 'daily' ? 'Every day' : `${h.week_count}/${h.weekly_target} this week`}</p>
              </div>
              <div className="flex items-center gap-1 text-sm font-medium" title="Current streak"><Flame className={cn('h-4 w-4', h.streak ? 'text-orange-500' : 'text-muted')} />{h.streak}<span className="text-xs font-normal text-muted">{h.frequency === 'daily' ? 'd' : 'w'}</span></div>
              <Button variant="ghost" size="icon" onClick={() => setEditing(h)} aria-label={`Edit ${h.name}`}><Pencil className="h-4 w-4" /></Button>
            </div>
            <div className="mt-3 grid grid-cols-7 gap-1.5">
              {h.week.map((d, i) => {
                const future = d.date > today
                return (
                  <button key={d.date} disabled={future} onClick={() => void doToggle(h.id, d.date)} aria-pressed={d.done} aria-label={`${WEEKDAYS[i]} ${d.date}`}
                    className={cn('flex flex-col items-center gap-1 rounded-lg py-1.5 text-[11px] transition-colors', d.date === today && 'bg-surface-2', future ? 'opacity-40' : 'hover:bg-surface-2')}>
                    <span className="text-muted">{WEEKDAYS[i]}</span>
                    <span className="grid h-6 w-6 place-items-center rounded-full border text-white" style={d.done ? { background: h.color, borderColor: h.color } : undefined}>{d.done && <Check className="h-3.5 w-3.5" />}</span>
                  </button>
                )
              })}
            </div>
          </li>))}</ul>}
      <HabitForm open={!!editing} onClose={() => setEditing(null)} habit={editing === 'new' ? undefined : editing ?? undefined} onSaved={load} />
    </div>
  )
}
