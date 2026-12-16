import { ArrowDown, ArrowUp } from 'lucide-react'
import { useEffect, useState } from 'react'
import { createList, deleteList, reorderLists, updateList } from '@/lib/db'
import { errorMessage } from '@/lib/errors'
import type { TaskList } from '@/lib/types'
import { cn } from '@/lib/utils'
import { useData } from '@/context/data'
import { useToast } from '@/context/toast'
import { Button, FieldError, Input, Label } from '@/components/ui/primitives'
import { Modal } from '@/components/ui/modal'

export const LIST_COLORS = ['#4f6ef7', '#7c5cff', '#e5484d', '#f59e0b', '#22a06b', '#0ea5b7', '#ec4899', '#64748b']

/** Create (list undefined) or edit/delete/reorder a custom list. */
export function ListFormModal({ open, onClose, list, onDeleted }: {
  open: boolean; onClose: () => void; list?: TaskList; onDeleted?: () => void
}) {
  const { lists } = useData()
  const toast = useToast()
  const [name, setName] = useState('')
  const [color, setColor] = useState(LIST_COLORS[0])
  const [error, setError] = useState('')

  useEffect(() => { if (open) { setName(list?.name ?? ''); setColor(list?.color ?? LIST_COLORS[0]); setError('') } }, [open, list])

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) { setError('Enter a list name.'); return }
    const p = list ? updateList(list.id, { name: name.trim(), color }) : createList(name, color, lists.length)
    p.catch((err) => toast(errorMessage(err), 'error'))
    onClose()
  }

  const remove = async () => {
    if (!list || !confirm(`Delete "${list.name}"? Its tasks move to Inbox.`)) return
    try { await deleteList(list.id); onClose(); onDeleted?.() } catch (err) { toast(errorMessage(err), 'error') }
  }

  const move = (dir: -1 | 1) => {
    if (!list) return
    const ids = lists.map((l) => l.id)
    const i = ids.indexOf(list.id), j = i + dir
    if (j < 0 || j >= ids.length) return
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
    reorderLists(ids).catch((err) => toast(errorMessage(err), 'error'))
  }

  return (
    <Modal open={open} onOpenChange={(o) => !o && onClose()} title={list ? 'Edit list' : 'New list'}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <Label htmlFor="list-name">Name</Label>
          <Input id="list-name" value={name} onChange={(e) => { setName(e.target.value); setError('') }} maxLength={100} autoFocus placeholder="e.g. University" />
          <FieldError message={error} />
        </div>
        <div>
          <Label>Color</Label>
          <div className="flex flex-wrap gap-2">
            {LIST_COLORS.map((c) => (
              <button type="button" key={c} onClick={() => setColor(c)} aria-label={`Color ${c}`} aria-pressed={color === c}
                className={cn('h-7 w-7 rounded-full ring-offset-2 ring-offset-surface', color === c && 'ring-2 ring-fg')} style={{ background: c }} />
            ))}
          </div>
        </div>
        <div className="flex items-center justify-between pt-1">
          {list ? (
            <div className="flex gap-1">
              <Button type="button" variant="ghost" size="icon" onClick={() => move(-1)} aria-label="Move list up"><ArrowUp className="h-4 w-4" /></Button>
              <Button type="button" variant="ghost" size="icon" onClick={() => move(1)} aria-label="Move list down"><ArrowDown className="h-4 w-4" /></Button>
              <Button type="button" variant="ghost" onClick={remove} className="text-danger">Delete</Button>
            </div>
          ) : <span />}
          <Button type="submit">{list ? 'Save' : 'Create list'}</Button>
        </div>
      </form>
    </Modal>
  )
}
