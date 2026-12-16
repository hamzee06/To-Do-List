import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore'
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { db } from '@/lib/firebase'
import { todayIn } from '@/lib/dates'
import { errorMessage } from '@/lib/errors'
import { computeCounts } from '@/lib/logic'
import type { Counts, FocusSession, HabitDoc, Tag, Task, TaskList } from '@/lib/types'
import { useAuth } from './auth'

interface DataCtx {
  tasks: Task[]
  lists: TaskList[]
  tags: Tag[]
  habits: HabitDoc[]
  focus: FocusSession[]
  counts: Counts
  today: string
  tz: string
  /** True once the first snapshot of every collection has arrived (from cache or server). */
  ready: boolean
  loadError: string | null
  selectedTaskId: string | null
  openTask: (id: string | null) => void
  quickAddOpen: boolean
  setQuickAddOpen: (o: boolean) => void
}
const Ctx = createContext<DataCtx>(null!)
export const useData = () => useContext(Ctx)

type Loaded = { tasks?: true; lists?: true; tags?: true; habits?: true; focus?: true }

/** Subscribes to the signed-in user's Firestore collections. Every write elsewhere shows up here
 *  immediately (local latency compensation), so no manual refetching is needed anywhere. */
export function DataProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const uid = user!.id
  const tz = user?.profile.timezone || 'UTC'
  const [tasks, setTasks] = useState<Task[]>([])
  const [lists, setLists] = useState<TaskList[]>([])
  const [tags, setTags] = useState<Tag[]>([])
  const [habits, setHabits] = useState<HabitDoc[]>([])
  const [focus, setFocus] = useState<FocusSession[]>([])
  const [loaded, setLoaded] = useState<Loaded>({})
  const [loadError, setLoadError] = useState<string | null>(null)
  const [selectedTaskId, openTask] = useState<string | null>(null)
  const [quickAddOpen, setQuickAddOpen] = useState(false)
  const [today, setToday] = useState(() => todayIn(tz))

  useEffect(() => {
    const mk = <T,>(name: keyof Loaded, set: (v: T[]) => void, q?: ReturnType<typeof query>) =>
      onSnapshot(q ?? collection(db, 'users', uid, name), (snap) => {
        set(snap.docs.map((d) => ({ id: d.id, ...(d.data() as object) }) as unknown as T))
        setLoaded((l) => ({ ...l, [name]: true }))
      }, (err) => setLoadError(errorMessage(err, 'Could not load your data.')))
    const unsubs = [
      mk<Task>('tasks', setTasks),
      mk<TaskList>('lists', (v) => setLists([...v].sort((a, b) => a.position - b.position))),
      mk<Tag>('tags', (v) => setTags([...v].sort((a, b) => a.name.localeCompare(b.name)))),
      mk<HabitDoc>('habits', (v) => setHabits([...v].sort((a, b) => a.created_at - b.created_at))),
      mk<FocusSession>('focus', setFocus, query(collection(db, 'users', uid, 'focus'), orderBy('completed_at', 'desc'), limit(400))),
    ]
    return () => unsubs.forEach((u) => u())
  }, [uid])

  // keep "today" correct across midnight and timezone changes
  useEffect(() => {
    setToday(todayIn(tz))
    const id = setInterval(() => setToday(todayIn(tz)), 30_000)
    return () => clearInterval(id)
  }, [tz])

  const counts = useMemo(() => computeCounts(tasks, today), [tasks, today])
  const ready = ['tasks', 'lists', 'tags', 'habits', 'focus'].every((k) => loaded[k as keyof Loaded])

  const value = useMemo(() => ({
    tasks, lists, tags, habits, focus, counts, today, tz, ready, loadError, selectedTaskId, openTask, quickAddOpen, setQuickAddOpen,
  }), [tasks, lists, tags, habits, focus, counts, today, tz, ready, loadError, selectedTaskId, quickAddOpen])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
