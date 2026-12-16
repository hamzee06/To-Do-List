import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useMemo, useState } from 'react'
import { updateTask } from '@/lib/db'
import { errorMessage } from '@/lib/errors'
import { addDays, parseYmd, startOfWeek, WEEKDAYS, ymd } from '@/lib/dates'
import { PRIORITIES, type Task } from '@/lib/types'
import { cn } from '@/lib/utils'
import { useData } from '@/context/data'
import { useToast } from '@/context/toast'
import { useTasks } from '@/hooks/useTasks'
import { QuickAdd } from '@/components/QuickAdd'
import { TaskRow } from '@/components/TaskRow'
import { Modal } from '@/components/ui/modal'
import { Button, EmptyState } from '@/components/ui/primitives'
import { friendlyDate } from '@/lib/dates'

type CalView = 'month' | 'week' | 'day'

export function CalendarPage() {
  const { today, openTask, lists } = useData()
  const toast = useToast()
  const [view, setView] = useState<CalView>('month')
  const [cursor, setCursor] = useState(today)
  const [creating, setCreating] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState<string | null>(null)

  const { rangeStart, rangeEnd, days } = useMemo(() => {
    const c = parseYmd(cursor)
    let s: string, n: number
    if (view === 'month') { s = startOfWeek(ymd(new Date(c.getFullYear(), c.getMonth(), 1))); n = 42 }
    else if (view === 'week') { s = startOfWeek(cursor); n = 7 } else { s = cursor; n = 1 }
    const days = Array.from({ length: n }, (_, i) => addDays(s, i))
    return { rangeStart: s, rangeEnd: days[n - 1], days }
  }, [view, cursor])

  const { tasks } = useTasks({ due_from: rangeStart, due_to: rangeEnd })
  const { tasks: upcoming } = useTasks({ view: 'upcoming' })
  const byDay = useMemo(() => {
    const m: Record<string, Task[]> = {}
    tasks.forEach((t) => { if (t.due_date) (m[t.due_date] ??= []).push(t) })
    return m
  }, [tasks])

  const step = (dir: -1 | 1) => {
    const c = parseYmd(cursor)
    if (view === 'month') setCursor(ymd(new Date(c.getFullYear(), c.getMonth() + dir, 1)))
    else setCursor(addDays(cursor, dir * (view === 'week' ? 7 : 1)))
  }

  const title = parseYmd(cursor).toLocaleDateString(undefined, view === 'day'
    ? { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' } : { month: 'long', year: 'numeric' })

  const moveTask = (taskId: string, date: string) => {
    setDragOver(null)
    const t = tasks.find((x) => x.id === taskId)
    if (!t || t.due_date === date) return
    updateTask(taskId, { due_date: date })
      .then(() => toast(`Moved to ${friendlyDate(date, today)}`, 'success'))
      .catch((e) => toast(errorMessage(e), 'error'))
  }

  const chip = (t: Task) => {
    const color = t.priority ? PRIORITIES[t.priority].color : lists.find((l) => l.id === t.list)?.color ?? 'var(--accent)'
    const overdue = !t.completed && t.due_date! < today
    return (
      <button key={t.id} draggable onDragStart={(e) => e.dataTransfer.setData('text/task', t.id)}
        onClick={(e) => { e.stopPropagation(); openTask(t.id) }} title={t.title}
        className={cn('block w-full truncate rounded px-1.5 py-0.5 text-left text-[11px] leading-4 hover:opacity-80', t.completed && 'line-through opacity-50', overdue && 'ring-1 ring-danger')}
        style={{ background: `color-mix(in srgb, ${color} 18%, transparent)`, color }}>
        {t.due_time && <span className="mr-1 opacity-70">{t.due_time.slice(0, 5)}</span>}{t.title}
      </button>
    )
  }

  const cell = (d: string, tall: boolean) => {
    const items = byDay[d] ?? []
    const inMonth = view !== 'month' || parseYmd(d).getMonth() === parseYmd(cursor).getMonth()
    const max = tall ? 12 : 3
    return (
      <div key={d} onClick={() => setCreating(d)}
        onDragOver={(e) => { e.preventDefault(); setDragOver(d) }} onDragLeave={() => setDragOver(null)}
        onDrop={(e) => { e.preventDefault(); moveTask(e.dataTransfer.getData('text/task'), d) }}
        className={cn('min-w-0 cursor-pointer border-b border-r p-1 transition-colors hover:bg-surface-2/60', tall ? 'min-h-[320px]' : 'min-h-[84px] md:min-h-[108px]',
          !inMonth && 'bg-bg/60 text-muted', dragOver === d && 'bg-accent/10')}>
        <div className={cn('mb-1 grid h-6 w-6 place-items-center rounded-full text-xs', d === today && 'bg-accent font-semibold text-accent-fg')}>{parseYmd(d).getDate()}</div>
        <div className="space-y-0.5">
          {items.slice(0, max).map(chip)}
          {items.length > max && <p className="px-1 text-[11px] text-muted">+{items.length - max} more</p>}
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-6xl px-3 py-5 md:px-6">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-semibold tracking-tight">{title}</h1>
        <div className="flex rounded-lg border bg-surface p-0.5" role="group" aria-label="Calendar view">
          {(['month', 'week', 'day'] as const).map((v) => (
            <button key={v} onClick={() => setView(v)} aria-pressed={view === v}
              className={cn('rounded-md px-3 py-1 text-sm capitalize', view === v ? 'bg-accent text-accent-fg' : 'text-muted hover:text-fg')}>{v}</button>
          ))}
        </div>
        <Button variant="outline" size="sm" onClick={() => setCursor(today)}>Today</Button>
        <Button variant="outline" size="icon" onClick={() => step(-1)} aria-label="Previous"><ChevronLeft className="h-4 w-4" /></Button>
        <Button variant="outline" size="icon" onClick={() => step(1)} aria-label="Next"><ChevronRight className="h-4 w-4" /></Button>
      </div>

      {view === 'day' ? (
        <div className="rounded-xl border bg-surface p-4">
          <div className="mb-3"><QuickAdd defaultDate={cursor} /></div>
          {(byDay[cursor] ?? []).length === 0 ? <EmptyState icon={<ChevronRight className="h-5 w-5" />} title="Nothing scheduled" hint="Add a task for this day above." />
            : (byDay[cursor] ?? []).map((t) => <TaskRow key={t.id} task={t} />)}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-surface">
          <div className="grid grid-cols-7 border-b bg-surface-2/50">
            {WEEKDAYS.map((d) => <div key={d} className="border-r px-2 py-1.5 text-center text-xs font-medium text-muted last:border-r-0">{d}</div>)}
          </div>
          <div className="grid grid-cols-7 [&>div:nth-child(7n)]:border-r-0">{days.map((d) => cell(d, view === 'week'))}</div>
        </div>
      )}
      <p className="mt-2 text-xs text-muted">Click a date to add a task. Drag a task onto another day to reschedule it.</p>

      <section className="mt-6">
        <h2 className="mb-2 text-sm font-semibold">Upcoming deadlines</h2>
        {upcoming.length === 0 ? <p className="text-sm text-muted">No upcoming deadlines.</p>
          : <div className="rounded-xl border bg-surface p-1">{upcoming.slice(0, 6).map((t) => <TaskRow key={t.id} task={t} />)}</div>}
      </section>

      <Modal open={!!creating} onOpenChange={(o) => !o && setCreating(null)} title={creating ? `New task · ${friendlyDate(creating, today)}` : ''}>
        {creating && <QuickAdd autoFocus defaultDate={creating} onDone={() => setCreating(null)} />}
      </Modal>
    </div>
  )
}
