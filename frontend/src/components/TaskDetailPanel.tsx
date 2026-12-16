import { Bell, Copy, Plus, Repeat, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createTag, createTask, deleteTask, setCompleted, updateTask } from '@/lib/db'
import { utcIsoToZoned, WEEKDAYS, zonedToUtcIso } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { PRIORITIES, type Task } from '@/lib/types'
import { cn } from '@/lib/utils'
import { useData } from '@/context/data'
import { useToast } from '@/context/toast'
import { Button, Input, Label, Select, Spinner, Textarea } from '@/components/ui/primitives'

export function TaskDetailPanel({ taskId }: { taskId: string }) {
  const { tasks, lists, tags, tz, ready, openTask } = useData()
  const toast = useToast()
  const task = tasks.find((t) => t.id === taskId)
  const [title, setTitle] = useState(task?.title ?? '')
  const [desc, setDesc] = useState(task?.description ?? '')
  const [newSub, setNewSub] = useState('')
  const [newTag, setNewTag] = useState('')
  const [rDate, setRDate] = useState('')
  const [rTime, setRTime] = useState('09:00')
  const titleRef = useRef<HTMLInputElement>(null)
  const descRef = useRef<HTMLTextAreaElement>(null)

  // Close if the task was deleted (here or on another device).
  useEffect(() => { if (ready && !task) openTask(null) }, [ready, task, openTask])

  // Pull remote changes into the text fields unless the user is typing in them.
  useEffect(() => { if (task && document.activeElement !== titleRef.current) setTitle(task.title) }, [task?.title]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (task && document.activeElement !== descRef.current) setDesc(task.description) }, [task?.description]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (task?.reminder_at) { const z = utcIsoToZoned(task.reminder_at, tz); setRDate(z.date); setRTime(z.time) } else setRDate('')
  }, [task?.reminder_at, tz])

  const save = (patch: Partial<Omit<Task, 'id'>>) => {
    updateTask(taskId, patch).catch((e) => toast(errorMessage(e), 'error'))
  }

  const commitText = () => {
    if (!task) return
    if (!title.trim()) { setTitle(task.title); toast('Title can’t be empty.', 'error'); return }
    const patch: Partial<Task> = {}
    if (title.trim() !== task.title) patch.title = title.trim()
    if (desc !== task.description) patch.description = desc
    if (Object.keys(patch).length) save(patch)
  }

  // Autosave text after a pause so closing the panel never loses edits.
  useEffect(() => {
    if (!task || (title === task.title && desc === task.description) || !title.trim()) return
    const id = setTimeout(commitText, 800)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, desc])

  if (!task) return <div className="grid h-full place-items-center"><Spinner /></div>

  const remove = async () => {
    if (!confirm('Delete this task? This can’t be undone.')) return
    openTask(null)
    deleteTask(taskId).catch((e) => toast(errorMessage(e), 'error'))
  }
  const duplicate = () => {
    try {
      const { id, saved } = createTask({
        title: `${task.title} (copy)`, description: task.description, priority: task.priority, list: task.list,
        tags: task.tags, due_date: task.due_date, due_time: task.due_time,
        subtasks: task.subtasks.map((s) => ({ ...s, id: crypto.randomUUID(), done: false })),
      })
      saved.catch((e) => toast(errorMessage(e), 'error'))
      openTask(id); toast('Task duplicated.', 'success')
    } catch (e) { toast(errorMessage(e), 'error') }
  }

  const addSub = () => {
    if (!newSub.trim()) return
    save({ subtasks: [...task.subtasks, { id: crypto.randomUUID(), title: newSub.trim(), done: false }] })
    setNewSub('')
  }
  const toggleSub = (id: string, done: boolean) => save({ subtasks: task.subtasks.map((s) => (s.id === id ? { ...s, done } : s)) })
  const delSub = (id: string) => save({ subtasks: task.subtasks.filter((s) => s.id !== id) })

  const addTag = async () => {
    const name = newTag.trim().replace(/^#/, '')
    if (!name) return
    try {
      const existing = tags.find((t) => t.name.toLowerCase() === name.toLowerCase())
      const tag = existing ?? (await createTag(name))
      setNewTag('')
      if (!task.tags.includes(tag.id)) save({ tags: [...task.tags, tag.id] })
    } catch (e) { toast(errorMessage(e), 'error') }
  }

  const setReminder = (date: string, time: string) => {
    if (!date) { save({ reminder_at: null, reminder_notified: false }); return }
    save({ reminder_at: zonedToUtcIso(date, time || '09:00', tz), reminder_notified: false })
  }

  const askNotifications = async () => {
    if (!('Notification' in window)) { toast('This browser does not support notifications.', 'error'); return }
    if (Notification.permission === 'denied') { toast('Notifications are blocked. Enable them in your browser’s site settings.', 'error'); return }
    if (Notification.permission === 'default') await Notification.requestPermission()
  }

  return (
    <div className="flex h-full flex-col animate-slide-in">
      <div className="flex items-center justify-between border-b px-4 py-3">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={task.completed} onChange={(e) => setCompleted(task, e.target.checked).catch((err) => toast(errorMessage(err), 'error'))} className="h-4 w-4 accent-[var(--accent)]" />
          {task.completed ? 'Completed' : 'Mark complete'}
        </label>
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" onClick={duplicate} aria-label="Duplicate task"><Copy className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" onClick={remove} aria-label="Delete task"><Trash2 className="h-4 w-4 text-danger" /></Button>
          <Button variant="ghost" size="icon" onClick={() => openTask(null)} aria-label="Close details"><X className="h-4 w-4" /></Button>
        </div>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        <input
          ref={titleRef} value={title} onChange={(e) => setTitle(e.target.value)} onBlur={commitText} maxLength={300}
          aria-label="Task title" className="w-full bg-transparent text-lg font-semibold outline-none"
        />
        <Textarea ref={descRef} value={desc} onChange={(e) => setDesc(e.target.value)} onBlur={commitText} placeholder="Add a description…" aria-label="Description" />

        <div className="grid grid-cols-2 gap-3">
          <div><Label htmlFor="due">Due date</Label>
            <Input id="due" type="date" value={task.due_date ?? ''} onChange={(e) => save({ due_date: e.target.value || null, ...(e.target.value ? {} : { due_time: null, recurrence: 'none', recurrence_days: [] }) })} /></div>
          <div><Label htmlFor="dtime">Time</Label>
            <Input id="dtime" type="time" disabled={!task.due_date} value={task.due_time?.slice(0, 5) ?? ''} onChange={(e) => save({ due_time: e.target.value || null })} /></div>
        </div>

        <div>
          <Label>Priority</Label>
          <div className="flex gap-1.5">
            {PRIORITIES.map((p) => (
              <button key={p.value} onClick={() => save({ priority: p.value })} aria-pressed={task.priority === p.value}
                className={cn('flex-1 rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors', task.priority === p.value ? 'text-white' : 'hover:bg-surface-2')}
                style={task.priority === p.value ? { background: p.color, borderColor: p.color } : undefined}>{p.label}</button>
            ))}
          </div>
        </div>

        <div>
          <Label htmlFor="list">List</Label>
          <Select id="list" value={task.list ?? ''} onChange={(e) => save({ list: e.target.value || null })}>
            <option value="">Inbox</option>
            {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </Select>
        </div>

        <div>
          <Label>Tags</Label>
          <div className="flex flex-wrap gap-1.5">
            {tags.map((t) => {
              const on = task.tags.includes(t.id)
              return <button key={t.id} aria-pressed={on} onClick={() => save({ tags: on ? task.tags.filter((x) => x !== t.id) : [...task.tags, t.id] })}
                className={cn('rounded-full border px-2.5 py-1 text-xs', on ? 'border-accent bg-accent/10 text-accent' : 'text-muted hover:bg-surface-2')}>#{t.name}</button>
            })}
          </div>
          <div className="mt-2 flex gap-2">
            <Input value={newTag} onChange={(e) => setNewTag(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void addTag()} placeholder="New tag" aria-label="New tag" maxLength={50} />
            <Button variant="secondary" onClick={addTag} aria-label="Add tag"><Plus className="h-4 w-4" /></Button>
          </div>
        </div>

        <div>
          <Label>Reminder</Label>
          <div className="flex gap-2">
            <Input type="date" value={rDate} onChange={(e) => { setRDate(e.target.value); setReminder(e.target.value, rTime) }} aria-label="Reminder date" />
            <Input type="time" value={rTime} disabled={!rDate} onChange={(e) => { setRTime(e.target.value); setReminder(rDate, e.target.value) }} aria-label="Reminder time" className="w-32" />
            {rDate && <Button variant="ghost" size="icon" aria-label="Clear reminder" onClick={() => setReminder('', '')}><X className="h-4 w-4" /></Button>}
          </div>
          {rDate && 'Notification' in window && Notification.permission !== 'granted' && (
            <button onClick={askNotifications} className="mt-2 flex items-center gap-1.5 text-xs text-accent hover:underline">
              <Bell className="h-3 w-3" />Allow browser notifications to be alerted while TaskFlow is open
            </button>
          )}
        </div>

        <div>
          <Label>Repeat</Label>
          <div className="flex items-center gap-2"><Repeat className="h-4 w-4 text-muted" />
            <Select value={task.recurrence} disabled={!task.due_date} aria-label="Repeat"
              onChange={(e) => save({ recurrence: e.target.value as Task['recurrence'], recurrence_days: e.target.value === 'weekly' ? task.recurrence_days : [] })}>
              <option value="none">Does not repeat</option><option value="daily">Every day</option>
              <option value="weekly">Every week</option><option value="monthly">Every month</option>
            </Select>
          </div>
          {!task.due_date && <p className="mt-1 text-xs text-muted">Set a due date to repeat this task.</p>}
          {task.recurrence === 'weekly' && (
            <div className="mt-2 flex gap-1" role="group" aria-label="Repeat on days">
              {WEEKDAYS.map((d, i) => {
                const on = task.recurrence_days.includes(i)
                return <button key={d} aria-pressed={on} onClick={() => save({ recurrence_days: on ? task.recurrence_days.filter((x) => x !== i) : [...task.recurrence_days, i].sort() })}
                  className={cn('flex-1 rounded-md border py-1 text-xs', on ? 'border-accent bg-accent text-accent-fg' : 'text-muted hover:bg-surface-2')}>{d[0]}</button>
              })}
            </div>
          )}
        </div>

        <div>
          <Label>Subtasks {task.subtasks.length > 0 && `(${task.subtasks.filter((s) => s.done).length}/${task.subtasks.length})`}</Label>
          <ul className="space-y-1">
            {task.subtasks.map((s) => (
              <li key={s.id} className="group flex items-center gap-2 rounded-lg px-1 py-1 hover:bg-surface-2">
                <input type="checkbox" checked={s.done} onChange={(e) => toggleSub(s.id, e.target.checked)} aria-label={s.title} className="h-4 w-4 accent-[var(--accent)]" />
                <span className={cn('flex-1 text-sm', s.done && 'text-muted line-through')}>{s.title}</span>
                <button onClick={() => delSub(s.id)} aria-label={`Delete subtask ${s.title}`} className="text-muted opacity-0 hover:text-danger group-hover:opacity-100 focus:opacity-100"><X className="h-3.5 w-3.5" /></button>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex gap-2">
            <Input value={newSub} onChange={(e) => setNewSub(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addSub()} placeholder="Add a subtask" aria-label="New subtask" maxLength={300} />
            <Button variant="secondary" onClick={addSub} aria-label="Add subtask"><Plus className="h-4 w-4" /></Button>
          </div>
        </div>
      </div>
    </div>
  )
}
