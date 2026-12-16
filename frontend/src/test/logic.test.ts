import { describe, expect, it } from 'vitest'
import { computeCounts, currentStreak, filterTasks, focusStats, habitView, nextDueDate, occurrenceId } from '@/lib/logic'
import { tagId } from '@/lib/db'
import type { Task } from '@/lib/types'

const task = (o: Partial<Task>): Task => ({
  id: 'x', title: 't', description: '', priority: 0, due_date: null, due_time: null, completed: false, completed_at: null,
  list: null, tags: [], subtasks: [], reminder_at: null, reminder_notified: false, recurrence: 'none', recurrence_days: [],
  recurrence_source: null, anchor_day: null, created_at: 1, ...o,
})

describe('recurrence', () => {
  const n = (due_date: string, recurrence: Task['recurrence'], recurrence_days: number[] = [], anchor_day: number | null = null) =>
    nextDueDate({ due_date, recurrence, recurrence_days, anchor_day })
  it('daily / weekly / custom weekdays', () => {
    expect(n('2030-01-31', 'daily')).toBe('2030-02-01')
    expect(n('2030-01-07', 'weekly')).toBe('2030-01-14')
    expect(n('2030-01-07', 'weekly', [0, 2, 4])).toBe('2030-01-09') // Mon -> Wed
    expect(n('2030-01-11', 'weekly', [0, 4])).toBe('2030-01-14')    // Fri -> next Mon
  })
  it('monthly keeps its anchor day and clips short months', () => {
    expect(n('2030-12-31', 'monthly')).toBe('2031-01-31')
    expect(n('2030-01-31', 'monthly')).toBe('2030-02-28')
    expect(n('2030-02-28', 'monthly', [], 31)).toBe('2030-03-31') // anchor survives Feb
    expect(n('2030-01-01', 'none')).toBeNull()
  })
  it('occurrence ids are deterministic so duplicates are impossible', () => {
    expect(occurrenceId('abc', '2030-01-09')).toBe(occurrenceId('abc', '2030-01-09'))
    expect(occurrenceId('abc', '2030-01-09')).not.toBe(occurrenceId('abc', '2030-01-10'))
  })
})

describe('smart lists and filters', () => {
  const today = '2030-01-10'
  const lists = [{ id: 'L1', name: 'Work', color: '#000', position: 0 }]
  const tags = [{ id: 'urgent', name: 'urgent', color: '#000' }]
  const all = [
    task({ id: 'a', title: 'inbox one' }),
    task({ id: 'b', title: 'today', due_date: today, priority: 3 }),
    task({ id: 'c', title: 'later', due_date: '2030-01-13' }),
    task({ id: 'd', title: 'in list', list: 'L1' }),
    task({ id: 'e', title: 'old', due_date: '2030-01-01' }),
    task({ id: 'f', title: 'done', completed: true, completed_at: '2030-01-10T01:00:00Z', due_date: today }),
    task({ id: 'g', title: 'Buy milk', tags: ['urgent'], priority: 1 }),
    task({ id: 'h', title: 'Report', description: 'quarterly MILK numbers' }),
  ]
  const ids = (f: object) => filterTasks(all, f, { today, lists, tags }).map((t) => t.id).sort()
  it('inbox / today / upcoming / all / completed / overdue', () => {
    expect(ids({ view: 'inbox' })).toEqual(['a', 'b', 'c', 'e', 'g', 'h'])
    expect(ids({ view: 'today' })).toEqual(['b'])
    expect(ids({ view: 'upcoming' })).toEqual(['c'])
    expect(ids({ view: 'all' })).toEqual(['a', 'b', 'c', 'd', 'e', 'g', 'h'])
    expect(ids({ view: 'completed' })).toEqual(['f'])
    expect(ids({ view: 'overdue' })).toEqual(['e'])
  })
  it('list, tag, priority, status and date-range filters', () => {
    expect(ids({ list: 'L1' })).toEqual(['d'])
    expect(ids({ tag: 'urgent' })).toEqual(['g'])
    expect(ids({ priority: '3' })).toEqual(['b'])
    expect(ids({ status: 'completed' })).toEqual(['f'])
    expect(ids({ due_from: '2030-01-10', due_to: '2030-01-12' })).toEqual(['b', 'f'])
  })
  it('search covers title, description, list name and tag name', () => {
    expect(ids({ q: 'milk' })).toEqual(['g', 'h'])
    expect(ids({ q: 'work' })).toEqual(['d'])
    expect(ids({ q: 'URGENT' })).toEqual(['g'])
  })
  it('orders by completion, due date (undated last), then priority', () => {
    const order = filterTasks(all, { view: 'all' }, { today, lists, tags }).map((t) => t.id)
    expect(order.slice(0, 3)).toEqual(['e', 'b', 'c'])
  })
  it('counts match the lists', () => {
    expect(computeCounts(all, today)).toEqual({ inbox: 6, today: 1, upcoming: 1, all: 7, overdue: 1, lists: { L1: 1 } })
  })
})

describe('habits', () => {
  const today = '2030-01-10' // Thursday
  it('daily streak, with today still pending', () => {
    expect(currentStreak('daily', 1, ['2030-01-10', '2030-01-09', '2030-01-08'], today)).toBe(3)
    expect(currentStreak('daily', 1, ['2030-01-09', '2030-01-08'], today)).toBe(2)
    expect(currentStreak('daily', 1, ['2030-01-08'], today)).toBe(0)
  })
  it('weekly streak counts weeks that met the target', () => {
    const d = ['2030-01-07', '2030-01-08', '2030-01-01', '2029-12-31', '2029-12-25']
    expect(currentStreak('weekly', 2, d, today)).toBe(2)
  })
  it('habitView derives the week strip', () => {
    const v = habitView({ id: 'h', name: 'Read', color: '#000', frequency: 'daily', weekly_target: 1, done_dates: ['2030-01-07', '2030-01-10'], created_at: 1 }, today)
    expect(v.week.map((d) => d.done)).toEqual([true, false, false, true, false, false, false])
    expect(v.done_today).toBe(true)
    expect(v.week_count).toBe(2)
  })
})

describe('focus stats and tags', () => {
  it('sums only focus sessions by local day', () => {
    const s = focusStats([
      { kind: 'focus', duration_seconds: 1500, completed_at: '2030-01-10T10:00:00Z' },
      { kind: 'short_break', duration_seconds: 300, completed_at: '2030-01-10T10:30:00Z' },
      { kind: 'focus', duration_seconds: 1500, completed_at: '2030-01-09T10:00:00Z' },
    ], '2030-01-10', 'UTC')
    expect(s.today_sessions).toBe(1)
    expect(s.today_minutes).toBe(25)
    expect(s.last_7_days.at(-1)).toEqual({ date: '2030-01-10', minutes: 25 })
    expect(s.last_7_days.at(-2)).toEqual({ date: '2030-01-09', minutes: 25 })
  })
  it('tag ids are case-insensitive and Firestore-safe', () => {
    expect(tagId('Urgent')).toBe(tagId(' urgent '))
    expect(tagId('a/b')).not.toContain('/')
    expect(tagId('..')).not.toBe('..')
  })
})
