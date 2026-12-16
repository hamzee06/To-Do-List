// Shapes of the documents stored in Firestore under users/{uid}/… (ids come from the document id).
export interface Profile {
  timezone: string
  theme: 'light' | 'dark' | 'system'
  browser_notifications: boolean
  email_reminders: boolean
}
export interface User { id: string; email: string; first_name: string; profile: Profile }
export interface TaskList { id: string; name: string; color: string; position: number }
export interface Tag { id: string; name: string; color: string }
export interface Subtask { id: string; title: string; done: boolean }
export type Recurrence = 'none' | 'daily' | 'weekly' | 'monthly'
export interface Task {
  id: string
  title: string
  description: string
  priority: 0 | 1 | 2 | 3
  due_date: string | null      // 'YYYY-MM-DD' in the user's timezone (never shifted by UTC)
  due_time: string | null      // 'HH:MM'
  completed: boolean
  completed_at: string | null  // ISO instant (UTC)
  list: string | null          // list id; null = Inbox
  tags: string[]               // tag ids
  subtasks: Subtask[]
  reminder_at: string | null   // ISO instant (UTC)
  reminder_notified: boolean
  recurrence: Recurrence
  recurrence_days: number[]    // weekdays, Monday = 0
  recurrence_source: string | null
  anchor_day: number | null    // day-of-month a monthly series keeps (31st -> last day of short months)
  created_at: number
}
export interface Counts {
  inbox: number; today: number; upcoming: number; all: number; overdue: number
  lists: Record<string, number>
}
export interface HabitDoc {
  id: string; name: string; color: string; frequency: 'daily' | 'weekly'; weekly_target: number
  done_dates: string[]; created_at: number
}
export interface HabitDay { date: string; done: boolean }
export interface Habit extends HabitDoc {
  streak: number; week: HabitDay[]; done_today: boolean; week_count: number
}
export interface FocusSession {
  id: string; task: string | null; kind: 'focus' | 'short_break' | 'long_break'
  duration_seconds: number; completed_at: string
}

export const PRIORITIES = [
  { value: 0, label: 'None', color: 'var(--muted)' },
  { value: 1, label: 'Low', color: '#3b82f6' },
  { value: 2, label: 'Medium', color: '#f59e0b' },
  { value: 3, label: 'High', color: '#e5484d' },
] as const
