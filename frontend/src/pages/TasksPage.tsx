import { CheckCircle2, Inbox, ListTodo, Pencil, Search, Sun, CalendarClock } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { addDays, friendlyDate, startOfWeek } from '@/lib/dates'
import { PRIORITIES, type Task } from '@/lib/types'
import { useData } from '@/context/data'
import { useTasks } from '@/hooks/useTasks'
import { QuickAdd } from '@/components/QuickAdd'
import { TaskRow } from '@/components/TaskRow'
import { ListFormModal } from '@/components/ListFormModal'
import { Button, EmptyState, ErrorState, Select, Spinner } from '@/components/ui/primitives'
import { useNavigate } from 'react-router-dom'

type View = 'inbox' | 'today' | 'upcoming' | 'all' | 'completed' | 'list' | 'search'

const META = {
  inbox: { title: 'Inbox', icon: Inbox, empty: 'Your inbox is clear', hint: 'Tasks without a list land here.' },
  today: { title: 'Today', icon: Sun, empty: 'Nothing due today', hint: 'Enjoy the calm, or add a task above.' },
  upcoming: { title: 'Upcoming', icon: CalendarClock, empty: 'No upcoming tasks', hint: 'Tasks with a future due date show up here.' },
  all: { title: 'All Tasks', icon: ListTodo, empty: 'No active tasks', hint: 'Add your first task above.' },
  completed: { title: 'Completed', icon: CheckCircle2, empty: 'Nothing completed yet', hint: 'Finished tasks appear here. Click the circle to undo.' },
  list: { title: 'List', icon: ListTodo, empty: 'This list is empty', hint: 'Add a task to get started.' },
  search: { title: 'Search', icon: Search, empty: 'No matching tasks', hint: 'Try a different search or clear some filters.' },
} as const

export function TasksPage({ view }: { view: View }) {
  const { id: listId } = useParams()
  const [sp] = useSearchParams()
  const { lists, tags, today } = useData()
  const navigate = useNavigate()
  const [priority, setPriority] = useState('')
  const [tag, setTag] = useState('')
  const [due, setDue] = useState('')
  const [status, setStatus] = useState('')
  const [listFilter, setListFilter] = useState('')
  const [editing, setEditing] = useState(false)

  const q = sp.get('q') ?? ''
  const list = view === 'list' ? lists.find((l) => l.id === listId) : undefined
  const meta = META[view]
  const Icon = meta.icon

  const params = useMemo(() => {
    const p: Record<string, string | undefined> = { priority, tag }
    if (view === 'list') p.list = listId; else if (view === 'search') { p.q = q; p.status = status; p.list = listFilter } else p.view = view
    if (due === 'overdue') { p.due_to = addDays(today, -1); p.status = p.status || 'incomplete' }
    if (due === 'week') { p.due_from = startOfWeek(today); p.due_to = addDays(startOfWeek(today), 6) }
    if (view === 'list' && !status) p.status = 'incomplete'
    if (view === 'list' && status) p.status = status
    return p
  }, [view, listId, q, priority, tag, due, status, listFilter, today])

  const { tasks, loading, error, reload } = useTasks(view === 'search' && !q && !priority && !tag && !due && !status && !listFilter ? { view: 'all' } : params)

  const groups = useMemo(() => {
    if (view !== 'upcoming') return null
    const m = new Map<string, Task[]>()
    tasks.forEach((t) => m.set(t.due_date ?? '', [...(m.get(t.due_date ?? '') ?? []), t]))
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [tasks, view])

  if (view === 'list' && !list && lists.length > 0) return <EmptyState icon={<ListTodo className="h-6 w-6" />} title="List not found" hint="It may have been deleted." />

  const title = view === 'list' ? list?.name ?? '…' : view === 'search' ? (q ? `Results for “${q}”` : 'Search') : meta.title
  const defaultDate = view === 'today' ? today : ''
  const filtersActive = !!(priority || tag || due || status || listFilter)

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 md:px-8">
      <div className="mb-5 flex items-center gap-3">
        {list ? <span className="h-4 w-4 rounded-full" style={{ background: list.color }} /> : <Icon className="h-6 w-6 text-accent" />}
        <h1 className="flex-1 truncate text-2xl font-semibold tracking-tight">{title}</h1>
        {list && <Button variant="ghost" size="icon" onClick={() => setEditing(true)} aria-label="Edit list"><Pencil className="h-4 w-4" /></Button>}
        {!loading && <span className="text-sm text-muted">{tasks.length} {tasks.length === 1 ? 'task' : 'tasks'}</span>}
      </div>

      {view !== 'completed' && view !== 'search' && <div className="mb-4"><QuickAdd defaultList={list?.id ?? ''} defaultDate={defaultDate} /></div>}

      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Filters">
        <Select value={priority} onChange={(e) => setPriority(e.target.value)} aria-label="Filter by priority" className="h-8 w-auto text-xs">
          <option value="">Any priority</option>{PRIORITIES.filter((p) => p.value).map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
        </Select>
        {tags.length > 0 && <Select value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Filter by tag" className="h-8 w-auto text-xs">
          <option value="">Any tag</option>{tags.map((t) => <option key={t.id} value={t.id}>#{t.name}</option>)}</Select>}
        {(view === 'all' || view === 'list' || view === 'search') && <Select value={due} onChange={(e) => setDue(e.target.value)} aria-label="Filter by due date" className="h-8 w-auto text-xs">
          <option value="">Any due date</option><option value="overdue">Overdue</option><option value="week">This week</option></Select>}
        {(view === 'search' || view === 'list') && <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status" className="h-8 w-auto text-xs">
          <option value="">{view === 'list' ? 'Incomplete' : 'Any status'}</option><option value="completed">Completed</option>{view === 'search' && <option value="incomplete">Incomplete</option>}</Select>}
        {view === 'search' && <Select value={listFilter} onChange={(e) => setListFilter(e.target.value)} aria-label="Filter by list" className="h-8 w-auto text-xs">
          <option value="">Any list</option>{lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select>}
        {filtersActive && <Button variant="ghost" size="sm" onClick={() => { setPriority(''); setTag(''); setDue(''); setStatus(''); setListFilter('') }}>Clear filters</Button>}
      </div>

      {loading ? <div className="grid place-items-center py-16"><Spinner /></div>
        : error ? <ErrorState message={error} onRetry={reload} />
        : tasks.length === 0 ? <EmptyState icon={<Icon className="h-6 w-6" />} title={filtersActive ? 'No tasks match these filters' : meta.empty} hint={filtersActive ? 'Try clearing a filter.' : meta.hint} />
        : groups ? groups.map(([date, items]) => (
          <section key={date} className="mb-4"><h2 className="mb-1 px-3 text-xs font-semibold uppercase tracking-wide text-muted">{friendlyDate(date, today)}</h2>
            {items.map((t) => <TaskRow key={t.id} task={t} />)}</section>))
        : <div role="list">{tasks.map((t) => <TaskRow key={t.id} task={t} showList={view !== 'list'} />)}</div>}

      {list && <ListFormModal open={editing} onClose={() => setEditing(false)} list={list} onDeleted={() => navigate('/inbox')} />}
    </div>
  )
}
