import { useEffect, useRef } from 'react'
import { claimReminder } from '@/lib/db'
import { useAuth } from '@/context/auth'
import { useData } from '@/context/data'
import { useToast } from '@/context/toast'

/** While the app is open: shows a browser notification when a task's reminder time passes.
 *  (Reminders when the app is fully closed need a server push, which this serverless-free setup doesn't include.) */
export function ReminderWatcher() {
  const { user } = useAuth()
  const { tasks, openTask } = useData()
  const toast = useToast()
  const tasksRef = useRef(tasks)
  const seen = useRef(new Set<string>())
  tasksRef.current = tasks
  const notify = user?.profile.browser_notifications

  useEffect(() => {
    const check = async () => {
      const now = new Date().toISOString()
      for (const t of tasksRef.current) {
        if (!t.reminder_at || t.reminder_notified || t.completed || t.reminder_at > now) continue
        const key = `${t.id}@${t.reminder_at}`
        if (seen.current.has(key)) continue
        seen.current.add(key)
        try {
          if (!(await claimReminder(t.id))) continue
        } catch { seen.current.delete(key); continue } // offline: retry next tick
        toast(`Reminder: ${t.title}`, 'info')
        if (notify && 'Notification' in window && Notification.permission === 'granted') {
          const n = new Notification('Task reminder', { body: t.title, tag: t.id })
          n.onclick = () => { window.focus(); openTask(t.id) }
        }
      }
    }
    void check()
    const id = setInterval(check, 15_000)
    return () => clearInterval(id)
  }, [notify, openTask, toast])

  return null
}
