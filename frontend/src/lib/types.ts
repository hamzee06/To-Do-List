export interface Profile {
  timezone: string
  theme: 'light' | 'dark' | 'system'
  browser_notifications: boolean
  email_reminders: boolean
}
export interface User { id: string; email: string; first_name: string; profile: Profile }
export interface TaskList { id: string; name: string; color: string; position: number }
export interface Tag { id: string; name: string; color: string }
export interface Subtask { id: string; task: string; title: string; done: boolean; position: number }
export type Recurrence = 'none' | 'daily' | 'weekly' | 'monthly'
export interface Task {
  id: string
  title: string
  description: string
  priority: 0 | 1 | 2 | 3
  due_date: string | null
  due_time: string | null
  completed: boolean
  completed_at: string | null
  recurrence: Recurrence
  recurrence_days: number[]
  list: string | null
  tags: string[]
  subtasks: Subtask[]
  reminder_at: string | null
}
export interface Counts {
  inbox: number; today: number; upcoming: number; all: number; overdue: number
  lists: Record<string, number>
}
export interface HabitDay { date: string; done: boolean }
export interface Habit {
  id: string; name: string; color: string; frequency: 'daily' | 'weekly'; weekly_target: number
  streak: number; week: HabitDay[]; done_today: boolean; week_count: number
}
export interface FocusStats {
  today_sessions: number; today_minutes: number; total_sessions: number
  last_7_days: { date: string; minutes: number }[]
}
export interface DueReminder { id: string; task: string; task_title: string; remind_at: string }
export interface Dashboard {
  completed_today: number; pending: number; overdue: number
  upcoming: Task[]; habits: Habit[]; focus_minutes_today: number; focus_sessions_today: number
}

export const PRIORITIES = [
  { value: 0, label: 'None', color: 'var(--muted)' },
  { value: 1, label: 'Low', color: '#3b82f6' },
  { value: 2, label: 'Medium', color: '#f59e0b' },
  { value: 3, label: 'High', color: '#e5484d' },
] as const
