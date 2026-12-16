import { useMemo } from 'react'
import { filterTasks, type TaskFilter } from '@/lib/logic'
import { useData } from '@/context/data'

/** Smart lists / list views / search / calendar ranges, computed live from the Firestore snapshot. */
export function useTasks(params: TaskFilter | Record<string, string | undefined>) {
  const { tasks, lists, tags, today, ready, loadError } = useData()
  const key = JSON.stringify(params)
  const result = useMemo(() => {
    const clean = Object.fromEntries(Object.entries(JSON.parse(key)).filter(([, v]) => v)) as TaskFilter
    return filterTasks(tasks, clean, { today, lists, tags })
  }, [tasks, lists, tags, today, key])
  return { tasks: result, loading: !ready, error: loadError, reload: () => {} }
}
