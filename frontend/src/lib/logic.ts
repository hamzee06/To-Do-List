// Pure business logic (no Firebase imports) so it is easy to unit test.
import { addDays, parseYmd, startOfWeek, utcIsoToZoned, ymd } from './dates'
import type { Counts, Habit, HabitDoc, Tag, Task, TaskList } from './types'

// ---------- recurrence ----------
export function nextDueDate(t: Pick<Task, 'due_date' | 'recurrence' | 'recurrence_days' | 'anchor_day'>): string | null {
  const d = t.due_date
  if (!d || t.recurrence === 'none') return null
  if (t.recurrence === 'daily') return addDays(d, 1)
  if (t.recurrence === 'weekly') {
    const days = [...new Set(t.recurrence_days.filter((x) => Number.isInteger(x) && x >= 0 && x <= 6))]
    if (!days.length) return addDays(d, 7)
    for (let i = 1; i <= 7; i++) {
      const cand = addDays(d, i)
      if (days.includes((parseYmd(cand).getDay() + 6) % 7)) return cand
    }
  }
  if (t.recurrence === 'monthly') {
    const cur = parseYmd(d)
    const anchor = t.anchor_day ?? cur.getDate()
    const y = cur.getFullYear() + (cur.getMonth() === 11 ? 1 : 0)
    const m = (cur.getMonth() + 1) % 12
    const last = new Date(y, m + 1, 0).getDate()
    return ymd(new Date(y, m, Math.min(anchor, last)))
  }
  return null
}

/** Deterministic id for a series occurrence: writing it twice can never create two instances. */
export const occurrenceId = (sourceId: string, due: string) => `${sourceId}_${due}`

// ---------- smart lists, filters, counts ----------
export interface TaskFilter {
  view?: string; list?: string; tag?: string; priority?: string; status?: string
  q?: string; due_from?: string; due_to?: string
}

export function filterTasks(all: Task[], f: TaskFilter, ctx: { today: string; lists: TaskList[]; tags: Tag[] }): Task[] {
  const { today } = ctx
  let out = all.filter((t) => {
    switch (f.view) {
      case 'inbox': if (t.list || t.completed) return false; break
      case 'today': if (t.due_date !== today || t.completed) return false; break
      case 'upcoming': if (!t.due_date || t.due_date <= today || t.completed) return false; break
      case 'all': if (t.completed) return false; break
      case 'completed': if (!t.completed) return false; break
      case 'overdue': if (!t.due_date || t.due_date >= today || t.completed) return false; break
    }
    if (f.list && t.list !== f.list) return false
    if (f.tag && !t.tags.includes(f.tag)) return false
    if (f.priority !== undefined && f.priority !== '' && t.priority !== Number(f.priority)) return false
    if (f.status === 'completed' && !t.completed) return false
    if (f.status === 'incomplete' && t.completed) return false
    if (f.due_from && !(t.due_date && t.due_date >= f.due_from)) return false
    if (f.due_to && !(t.due_date && t.due_date <= f.due_to)) return false
    if (f.q) {
      const q = f.q.toLowerCase()
      const listName = ctx.lists.find((l) => l.id === t.list)?.name ?? ''
      const tagNames = ctx.tags.filter((g) => t.tags.includes(g.id)).map((g) => g.name)
      if (![t.title, t.description, listName, ...tagNames].some((s) => s.toLowerCase().includes(q))) return false
    }
    return true
  })
  out = [...out].sort(f.view === 'completed' ? byCompletedDesc : byDefault)
  return out
}

const byDefault = (a: Task, b: Task) =>
  Number(a.completed) - Number(b.completed)
  || (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999')
  || b.priority - a.priority
  || a.created_at - b.created_at
const byCompletedDesc = (a: Task, b: Task) => (b.completed_at ?? '').localeCompare(a.completed_at ?? '')

export function computeCounts(tasks: Task[], today: string): Counts {
  const open = tasks.filter((t) => !t.completed)
  const lists: Record<string, number> = {}
  open.forEach((t) => { if (t.list) lists[t.list] = (lists[t.list] ?? 0) + 1 })
  return {
    inbox: open.filter((t) => !t.list).length,
    today: open.filter((t) => t.due_date === today).length,
    upcoming: open.filter((t) => t.due_date && t.due_date > today).length,
    all: open.length,
    overdue: open.filter((t) => t.due_date && t.due_date < today).length,
    lists,
  }
}

// ---------- habits ----------
/** Daily: consecutive days ending today (or yesterday if today isn't checked yet).
 *  Weekly: consecutive weeks meeting the target (the in-progress week never breaks the streak). */
export function currentStreak(frequency: 'daily' | 'weekly', weeklyTarget: number, dates: Iterable<string>, today: string): number {
  const set = new Set(dates)
  if (frequency === 'daily') {
    let cursor = set.has(today) ? today : addDays(today, -1)
    let n = 0
    while (set.has(cursor)) { n++; cursor = addDays(cursor, -1) }
    return n
  }
  const counts = new Map<string, number>()
  set.forEach((d) => { const w = startOfWeek(d); counts.set(w, (counts.get(w) ?? 0) + 1) })
  let ws = startOfWeek(today)
  let n = 0
  if ((counts.get(ws) ?? 0) >= weeklyTarget) n++
  ws = addDays(ws, -7)
  while ((counts.get(ws) ?? 0) >= weeklyTarget) { n++; ws = addDays(ws, -7) }
  return n
}

export function habitView(h: HabitDoc, today: string): Habit {
  const set = new Set(h.done_dates)
  const start = startOfWeek(today)
  const week = Array.from({ length: 7 }, (_, i) => { const date = addDays(start, i); return { date, done: set.has(date) } })
  return {
    ...h,
    streak: currentStreak(h.frequency, h.weekly_target, set, today),
    week,
    done_today: set.has(today),
    week_count: week.filter((d) => d.done).length,
  }
}

// ---------- focus stats ----------
export function focusStats(sessions: { kind: string; duration_seconds: number; completed_at: string }[], today: string, tz: string) {
  const focus = sessions.filter((s) => s.kind === 'focus')
  const localDay = (iso: string) => utcIsoToZoned(iso, tz).date
  const secsOn = (d: string) => focus.filter((s) => localDay(s.completed_at) === d).reduce((a, s) => a + s.duration_seconds, 0)
  const todays = focus.filter((s) => localDay(s.completed_at) === today)
  return {
    today_sessions: todays.length,
    today_minutes: Math.floor(secsOn(today) / 60),
    last_7_days: Array.from({ length: 7 }, (_, i) => { const d = addDays(today, i - 6); return { date: d, minutes: Math.floor(secsOn(d) / 60) } }),
  }
}
