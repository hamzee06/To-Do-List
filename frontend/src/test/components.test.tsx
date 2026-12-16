import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LoginPage } from '@/pages/AuthPages'
import { QuickAdd } from '@/components/QuickAdd'
import { TaskRow } from '@/components/TaskRow'
import type { Task } from '@/lib/types'

const login = vi.fn()
vi.mock('@/context/auth', () => ({ useAuth: () => ({ login, user: null }) }))
vi.mock('@/context/data', () => ({
  useData: () => ({ lists: [{ id: 'l1', name: 'Work', color: '#f00', position: 0 }], tags: [], today: '2030-01-10', openTask: vi.fn(), selectedTaskId: null }),
}))
vi.mock('@/context/toast', () => ({ useToast: () => vi.fn() }))

const createTask = vi.fn()
const setCompleted = vi.fn()
vi.mock('@/lib/db', () => ({ createTask: (...a: unknown[]) => createTask(...a), setCompleted: (...a: unknown[]) => setCompleted(...a) }))

const task: Task = {
  id: 't1', title: 'Write report', description: '', priority: 3, due_date: '2030-01-09', due_time: null, completed: false,
  completed_at: null, list: 'l1', tags: [], subtasks: [], reminder_at: null, reminder_notified: false,
  recurrence: 'none', recurrence_days: [], recurrence_source: null, anchor_day: null, created_at: 1,
}

beforeEach(() => {
  vi.clearAllMocks()
  createTask.mockReturnValue({ id: 'new', saved: Promise.resolve() })
  setCompleted.mockResolvedValue(undefined)
})

describe('form validation', () => {
  it('login rejects empty/invalid input without calling Firebase', async () => {
    render(<MemoryRouter><LoginPage /></MemoryRouter>)
    await userEvent.click(screen.getByRole('button', { name: /log in/i }))
    expect(screen.getByText(/valid email/i)).toBeInTheDocument()
    expect(screen.getByText(/enter your password/i)).toBeInTheDocument()
    expect(login).not.toHaveBeenCalled()
  })
  it('login submits valid credentials', async () => {
    login.mockResolvedValue(undefined)
    render(<MemoryRouter><LoginPage /></MemoryRouter>)
    await userEvent.type(screen.getByLabelText(/email/i), 'a@b.co')
    await userEvent.type(screen.getByLabelText(/password/i), 'secret123')
    await userEvent.click(screen.getByRole('button', { name: /log in/i }))
    await waitFor(() => expect(login).toHaveBeenCalledWith('a@b.co', 'secret123'))
  })
  it('login shows a friendly message for a wrong password', async () => {
    login.mockRejectedValue({ code: 'auth/invalid-credential' })
    render(<MemoryRouter><LoginPage /></MemoryRouter>)
    await userEvent.type(screen.getByLabelText(/email/i), 'a@b.co')
    await userEvent.type(screen.getByLabelText(/password/i), 'nope')
    await userEvent.click(screen.getByRole('button', { name: /log in/i }))
    expect(await screen.findByText('Incorrect email or password.')).toBeInTheDocument()
  })
})

describe('task creation', () => {
  it('blocks an empty title', async () => {
    render(<QuickAdd />)
    await userEvent.click(screen.getByRole('button', { name: /^add$/i }))
    expect(screen.getByRole('alert')).toHaveTextContent(/enter a task title/i)
    expect(createTask).not.toHaveBeenCalled()
  })
  it('creates the task with the chosen options', async () => {
    render(<QuickAdd defaultList="l1" defaultDate="2030-01-10" />)
    await userEvent.type(screen.getByLabelText('Task title'), 'Buy milk')
    await userEvent.selectOptions(screen.getByLabelText('Priority'), '2')
    await userEvent.click(screen.getByRole('button', { name: /^add$/i }))
    expect(createTask).toHaveBeenCalledWith({ title: 'Buy milk', priority: 2, list: 'l1', due_date: '2030-01-10' })
    expect(screen.getByLabelText('Task title')).toHaveValue('') // cleared for the next task
  })
})

describe('task row accessibility', () => {
  it('has no interactive control nested inside another', () => {
    const { container } = render(<TaskRow task={task} />)
    expect(container.querySelectorAll('button button, [role="button"] button, button [role="button"]')).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Open task: Write report' })).toBeInTheDocument()
    expect(screen.getAllByRole('button')).toHaveLength(2) // complete + open
  })
})

describe('task completion', () => {
  it('completes a task via the checkbox and flags overdue', async () => {
    render(<TaskRow task={task} />)
    expect(screen.getByText('Yesterday')).toHaveClass('text-danger')
    await userEvent.click(screen.getByRole('button', { name: /complete "write report"/i }))
    expect(setCompleted).toHaveBeenCalledWith(task, true)
  })
  it('offers undo for completed tasks', async () => {
    const done = { ...task, completed: true }
    render(<TaskRow task={done} />)
    await userEvent.click(screen.getByRole('button', { name: /mark "write report" incomplete/i }))
    expect(setCompleted).toHaveBeenCalledWith(done, false)
  })
})
