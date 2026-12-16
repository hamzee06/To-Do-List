// All Firestore reads/writes live here. Data is private per user: everything sits under users/{uid}/…
// and firestore.rules only lets that uid touch it.
import {
  arrayRemove, arrayUnion, collection, deleteDoc, doc, getDocs, query, runTransaction, setDoc, updateDoc, where, writeBatch,
} from 'firebase/firestore'
import { auth, db } from './firebase'
import { parseYmd } from './dates'
import { nextDueDate, occurrenceId } from './logic'
import type { FocusSession, HabitDoc, Tag, Task, TaskList } from './types'

export const uid = () => {
  const u = auth.currentUser?.uid
  if (!u) throw new Error('You are signed out. Please log in again.')
  return u
}
export const userDoc = () => doc(db, 'users', uid())
export const col = (name: 'tasks' | 'lists' | 'tags' | 'habits' | 'focus') => collection(db, 'users', uid(), name)
const ref = (name: Parameters<typeof col>[0], id: string) => doc(db, 'users', uid(), name, id)

// ---------- tasks ----------
export type NewTask = Partial<Omit<Task, 'id' | 'created_at'>> & { title: string }

export function createTask(input: NewTask): { id: string; saved: Promise<void> } {
  const title = input.title.trim()
  if (!title) throw new Error('Enter a task title.')
  if (input.recurrence && input.recurrence !== 'none' && !input.due_date) throw new Error('Recurring tasks need a due date.')
  const r = doc(col('tasks'))
  const data = {
    description: '', priority: 0, due_date: null, due_time: null, completed: false, completed_at: null, list: null,
    tags: [], subtasks: [], reminder_at: null, reminder_notified: false, recurrence: 'none', recurrence_days: [],
    recurrence_source: null, anchor_day: null,
    ...input, title, created_at: Date.now(),
  }
  return { id: r.id, saved: setDoc(r, data) }
}

export const updateTask = (id: string, patch: Partial<Omit<Task, 'id'>>) =>
  updateDoc(ref('tasks', id), { ...patch, updated_at: Date.now() })

export const deleteTask = (id: string) => deleteDoc(ref('tasks', id))

/** Complete / un-complete. Completing a repeating task creates the next occurrence exactly once:
 *  its document id is derived from (series, date), and the check-and-create runs in a transaction. */
export async function setCompleted(task: Task, completed: boolean): Promise<void> {
  const completed_at = completed ? new Date().toISOString() : null
  if (!completed || task.recurrence === 'none' || !task.due_date) {
    await updateDoc(ref('tasks', task.id), { completed, completed_at, updated_at: Date.now() })
    return
  }
  await runTransaction(db, async (tx) => {
    const cur = await tx.get(ref('tasks', task.id))
    if (!cur.exists() || cur.data().completed) return
    const t = cur.data() as Omit<Task, 'id'>
    const source = t.recurrence_source ?? task.id
    const anchor = t.anchor_day ?? parseYmd(t.due_date!).getDate()
    const next = nextDueDate({ ...t, anchor_day: anchor })
    const nextRef = next ? ref('tasks', occurrenceId(source, next)) : null
    const nextSnap = nextRef ? await tx.get(nextRef) : null // all reads first
    tx.update(ref('tasks', task.id), { completed: true, completed_at, updated_at: Date.now() })
    if (nextRef && next && !nextSnap!.exists()) {
      const shiftMs = Math.round((parseYmd(next).getTime() - parseYmd(t.due_date!).getTime()) / 86_400_000) * 86_400_000
      tx.set(nextRef, {
        ...t, completed: false, completed_at: null, due_date: next, recurrence_source: source, anchor_day: anchor,
        subtasks: t.subtasks.map((s) => ({ ...s, done: false })),
        reminder_at: t.reminder_at ? new Date(Date.parse(t.reminder_at) + shiftMs).toISOString() : null,
        reminder_notified: false, created_at: Date.now(),
      })
    }
  })
}

// ---------- lists ----------
export const createList = (name: string, color: string, position: number) =>
  setDoc(doc(col('lists')), { name: name.trim(), color, position })
export const updateList = (id: string, patch: Partial<Pick<TaskList, 'name' | 'color'>>) => updateDoc(ref('lists', id), patch)

export async function deleteList(id: string) {
  const tasks = await getDocs(query(col('tasks'), where('list', '==', id)))
  const batch = writeBatch(db)
  tasks.forEach((d) => batch.update(d.ref, { list: null })) // tasks fall back to Inbox, never deleted
  batch.delete(ref('lists', id))
  await batch.commit()
}

export async function reorderLists(ids: string[]) {
  const batch = writeBatch(db)
  ids.forEach((id, i) => batch.update(ref('lists', id), { position: i }))
  await batch.commit()
}

// ---------- tags ----------
/** Tag ids are derived from the name, so a name can only exist once. */
export const tagId = (name: string) => encodeURIComponent(name.trim().toLowerCase()).replace(/\./g, '%2E')
export async function createTag(name: string, color = '#8b93a7'): Promise<Tag> {
  const clean = name.trim().replace(/^#/, '')
  if (!clean) throw new Error('Enter a tag name.')
  const id = tagId(clean)
  await setDoc(ref('tags', id), { name: clean, color })
  return { id, name: clean, color }
}

// ---------- habits ----------
export type HabitInput = Pick<HabitDoc, 'name' | 'color' | 'frequency' | 'weekly_target'>
export const createHabit = (h: HabitInput) => setDoc(doc(col('habits')), { ...h, done_dates: [], created_at: Date.now() })
export const updateHabit = (id: string, h: HabitInput) => updateDoc(ref('habits', id), h)
export const deleteHabit = (id: string) => deleteDoc(ref('habits', id))
export const toggleHabitDay = (h: HabitDoc, date: string) =>
  updateDoc(ref('habits', h.id), { done_dates: h.done_dates.includes(date) ? arrayRemove(date) : arrayUnion(date) })

// ---------- focus ----------
export const addFocusSession = (s: Omit<FocusSession, 'id'>) => setDoc(doc(col('focus')), s)

// ---------- reminders ----------
/** Atomically mark a reminder as shown. Returns true only for the one caller that flipped it, so two
 *  open tabs/devices can never both notify. */
export const claimReminder = (taskId: string) =>
  runTransaction(db, async (tx) => {
    const snap = await tx.get(ref('tasks', taskId))
    if (!snap.exists() || snap.data().reminder_notified || snap.data().completed) return false
    tx.update(ref('tasks', taskId), { reminder_notified: true })
    return true
  })
