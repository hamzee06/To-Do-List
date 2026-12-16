import { useCallback, useEffect, useState } from 'react'
import { api, errorMessage } from '@/lib/api'
import type { Task } from '@/lib/types'
import { useData } from '@/context/data'

/** Fetches tasks for the given query params; refetches automatically after any mutation (data.version). */
export function useTasks(params: Record<string, string | undefined>) {
  const { version } = useData()
  const [tasks, setTasks] = useState<Task[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const key = JSON.stringify(params)

  const load = useCallback(async () => {
    try {
      const clean = Object.fromEntries(Object.entries(JSON.parse(key)).filter(([, v]) => v))
      const { data } = await api.get<Task[]>('/tasks/', { params: clean })
      setTasks(data)
      setError(null)
    } catch (e) {
      setError(errorMessage(e, 'Could not load tasks.'))
    } finally {
      setLoading(false)
    }
  }, [key])

  useEffect(() => { void load() }, [load, version])
  return { tasks, loading, error, reload: load }
}

export async function setCompleted(id: string, completed: boolean) {
  await api.patch(`/tasks/${id}/`, { completed })
}
