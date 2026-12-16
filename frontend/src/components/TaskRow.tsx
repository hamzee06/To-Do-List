import { Check, Flag, ListChecks, Repeat, Bell } from 'lucide-react'
import { friendlyDate } from '@/lib/dates'
import { PRIORITIES, type Task } from '@/lib/types'
import { cn } from '@/lib/utils'
import { useData } from '@/context/data'
import { useToast } from '@/context/toast'
import { errorMessage } from '@/lib/errors'
import { setCompleted } from '@/lib/db'

export function TaskRow({ task, showList = true }: { task: Task; showList?: boolean }) {
  const { lists, tags, today, openTask, selectedTaskId } = useData()
  const toast = useToast()
  const list = lists.find((l) => l.id === task.list)
  const overdue = !task.completed && task.due_date !== null && task.due_date < today
  const pr = PRIORITIES[task.priority]
  const doneSubs = task.subtasks.filter((s) => s.done).length
  const taskTags = tags.filter((t) => task.tags.includes(t.id))

  const toggle = (e: React.MouseEvent) => {
    e.stopPropagation()
    // The live snapshot updates the list instantly; only failures need reporting.
    setCompleted(task, !task.completed).catch((err) => toast(errorMessage(err), 'error'))
  }

  return (
    // Plain container: two sibling buttons (checkbox, open) instead of a button nested in a button.
    // Mouse users can click anywhere on the row; keyboard/screen-reader users use the two real buttons.
    <div
      onClick={() => openTask(task.id)}
      className={cn('group flex cursor-pointer items-start gap-3 rounded-xl border border-transparent px-3 py-2.5 transition-colors hover:bg-surface-2 animate-fade-in',
        selectedTaskId === task.id && 'bg-surface-2 border-border')}
    >
      <button
        onClick={toggle} aria-label={task.completed ? `Mark "${task.title}" incomplete` : `Complete "${task.title}"`}
        aria-pressed={task.completed}
        className={cn('mt-0.5 grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border-2 transition-colors',
          task.completed ? 'border-accent bg-accent text-accent-fg' : 'hover:bg-accent/10')}
        style={!task.completed && task.priority ? { borderColor: pr.color } : undefined}
      >
        {task.completed && <Check className="h-3 w-3" strokeWidth={3} />}
      </button>
      <button type="button" onClick={(e) => { e.stopPropagation(); openTask(task.id) }} aria-label={`Open task: ${task.title}`}
        className="min-w-0 flex-1 rounded-md text-left">
        <span className={cn('block truncate text-sm', task.completed && 'text-muted line-through')}>{task.title}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
          {task.due_date && (
            <span className={cn(overdue && 'font-medium text-danger', task.due_date === today && !task.completed && 'text-accent')}>
              {friendlyDate(task.due_date, today)}{task.due_time ? ` ${task.due_time.slice(0, 5)}` : ''}
            </span>
          )}
          {task.recurrence !== 'none' && <Repeat className="h-3 w-3" aria-label="Recurring" />}
          {task.reminder_at && <Bell className="h-3 w-3" aria-label="Has reminder" />}
          {task.subtasks.length > 0 && <span className="inline-flex items-center gap-1"><ListChecks className="h-3 w-3" />{doneSubs}/{task.subtasks.length}</span>}
          {taskTags.map((t) => <span key={t.id}>#{t.name}</span>)}
          {showList && list && <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full" style={{ background: list.color }} />{list.name}</span>}
        </span>
      </button>
      {task.priority > 0 && <Flag className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color: pr.color }} aria-label={`${pr.label} priority`} />}
    </div>
  )
}
