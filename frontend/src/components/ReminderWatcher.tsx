import { useEffect, useRef } from 'react'
import { api } from '@/lib/api'
import type { DueReminder } from '@/lib/types'
import { useAuth } from '@/context/auth'
import { useData } from '@/context/data'
import { useToast } from '@/context/toast'

/** Polls for due reminders while the app is open and shows a browser notification.
 *  The server-side `send_reminders` worker covers email when the tab is closed. */
export function ReminderWatcher() {
  const { user } = useAuth()
  const { openTask, bump } = useData()
  const toast = useToast()
  const seen = useRef(new Set<string>())

  useEffect(() => {
    let alive = true
    const check = async () => {
      try {
        const { data } = await api.get<DueReminder[]>('/reminders/due/')
        for (const r of data) {
          if (!alive || seen.current.has(r.id)) continue
          seen.current.add(r.id)
          // ack claims the reminder atomically, so two open tabs can't both notify
          const { data: res } = await api.post(`/reminders/${r.id}/ack/`)
          if (!res.claimed) continue
          toast(`Reminder: ${r.task_title}`, 'info')
          if (user?.profile.browser_notifications && 'Notification' in window && Notification.permission === 'granted') {
            const n = new Notification('Task reminder', { body: r.task_title, tag: r.id })
            n.onclick = () => { window.focus(); openTask(r.task) }
          }
          bump()
        }
      } catch { /* offline or logged out: try next tick */ }
    }
    void check()
    const id = setInterval(check, 30_000)
    return () => { alive = false; clearInterval(id) }
  }, [user?.profile.browser_notifications, openTask, bump, toast])

  return null
}
