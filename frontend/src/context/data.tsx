import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api } from '@/lib/api'
import { todayIn } from '@/lib/dates'
import type { Counts, Tag, TaskList } from '@/lib/types'
import { useAuth } from './auth'

interface DataCtx {
  lists: TaskList[]
  tags: Tag[]
  counts: Counts | null
  today: string
  tz: string
  /** Increments after any mutation so views refetch. */
  version: number
  bump: () => void
  reloadMeta: () => Promise<void>
  selectedTaskId: string | null
  openTask: (id: string | null) => void
  quickAddOpen: boolean
  setQuickAddOpen: (o: boolean) => void
}
const Ctx = createContext<DataCtx>(null!)
export const useData = () => useContext(Ctx)

export function DataProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const tz = user?.profile.timezone || 'UTC'
  const [lists, setLists] = useState<TaskList[]>([])
  const [tags, setTags] = useState<Tag[]>([])
  const [counts, setCounts] = useState<Counts | null>(null)
  const [version, setVersion] = useState(0)
  const [selectedTaskId, openTask] = useState<string | null>(null)
  const [quickAddOpen, setQuickAddOpen] = useState(false)
  const [today, setToday] = useState(() => todayIn(tz))

  const reloadMeta = useCallback(async () => {
    const [l, t, c] = await Promise.all([api.get('/lists/'), api.get('/tags/'), api.get('/tasks/counts/')])
    setLists(l.data); setTags(t.data); setCounts(c.data)
  }, [])

  const bump = useCallback(() => setVersion((v) => v + 1), [])
  useEffect(() => { reloadMeta().catch(() => {}) }, [version, reloadMeta])

  // keep "today" correct across midnight and timezone changes
  useEffect(() => {
    setToday(todayIn(tz))
    const id = setInterval(() => setToday(todayIn(tz)), 60_000)
    return () => clearInterval(id)
  }, [tz])
  useEffect(() => { bump() }, [today, bump])

  const value = useMemo(() => ({ lists, tags, counts, today, tz, version, bump, reloadMeta, selectedTaskId, openTask, quickAddOpen, setQuickAddOpen }),
    [lists, tags, counts, today, tz, version, bump, reloadMeta, selectedTaskId, quickAddOpen])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
