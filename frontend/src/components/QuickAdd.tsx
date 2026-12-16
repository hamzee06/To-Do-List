import { Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createTask } from '@/lib/db'
import { errorMessage } from '@/lib/errors'
import { PRIORITIES } from '@/lib/types'
import { useData } from '@/context/data'
import { useToast } from '@/context/toast'
import { Button, Input, Select } from '@/components/ui/primitives'

export function QuickAdd({ defaultList = '', defaultDate = '', autoFocus = false, onDone }: {
  defaultList?: string; defaultDate?: string; autoFocus?: boolean; onDone?: () => void
}) {
  const { lists } = useData()
  const toast = useToast()
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(defaultDate)
  const [priority, setPriority] = useState(0)
  const [list, setList] = useState(defaultList)
  const [error, setError] = useState('')
  const ref = useRef<HTMLInputElement>(null)

  useEffect(() => { setList(defaultList) }, [defaultList])
  useEffect(() => { setDate(defaultDate) }, [defaultDate])
  useEffect(() => { if (autoFocus) ref.current?.focus() }, [autoFocus])

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!title.trim()) { setError('Enter a task title.'); return }
    try {
      // Not awaited: the task appears instantly (and works offline); a rejected write is reported below.
      const { saved } = createTask({ title, priority: priority as 0 | 1 | 2 | 3, list: list || null, due_date: date || null })
      saved.catch((err) => toast(errorMessage(err), 'error'))
      setTitle(''); setPriority(0); setError('')
      onDone?.()
      ref.current?.focus()
    } catch (err) { setError(errorMessage(err)) }
  }

  return (
    <form onSubmit={submit} className="rounded-xl border bg-surface p-2 shadow-card" aria-label="Add task">
      <div className="flex items-center gap-2">
        <Plus className="ml-2 h-4 w-4 shrink-0 text-muted" />
        <input
          ref={ref} value={title} onChange={(e) => { setTitle(e.target.value); setError('') }}
          onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') submit() }}
          placeholder="Add a task…" aria-label="Task title" maxLength={300}
          className="h-9 flex-1 bg-transparent text-sm outline-none placeholder:text-muted"
        />
        <Button type="submit" size="sm">Add</Button>
      </div>
      <div className="mt-2 flex flex-wrap gap-2 px-1 pb-1">
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Due date" className="h-8 w-auto text-xs" />
        <Select value={priority} onChange={(e) => setPriority(Number(e.target.value))} aria-label="Priority" className="h-8 w-auto text-xs">
          {PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.value ? `${p.label} priority` : 'No priority'}</option>)}
        </Select>
        <Select value={list} onChange={(e) => setList(e.target.value)} aria-label="List" className="h-8 w-auto text-xs">
          <option value="">Inbox</option>
          {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </Select>
      </div>
      {error && <p role="alert" className="px-2 pb-1 text-xs text-danger">{error}</p>}
    </form>
  )
}
