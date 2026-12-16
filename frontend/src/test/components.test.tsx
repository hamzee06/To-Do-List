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

const bump = vi.fn()
vi.mock('@/context/data', () => ({
  useData: () => ({ lists: [{ id: 'l1', name: 'Work', color: '#f00', position: 0 }], tags: [], today: '2030-01-10', bump, openTask: vi.fn(), selectedTaskId: null }),
}))
vi.mock('@/context/toast', () => ({ useToast: () => vi.fn() }))

const post = vi.fn()
const patch = vi.fn()
vi.mock('@/lib/api', async (orig) => ({ ...(await orig<typeof import('@/lib/api')>()), api: { post: (...a: unknown[]) => post(...a), patch: (...a: unknown[]) => patch(...a) } }))

const task: Task = {
  id: 't1', title: 'Write report', description: '', priority: 3, due_date: '2030-01-09', due_time: null, completed: false,
  completed_at: null, recurrence: 'none', recurrence_days: [], list: 'l1', tags: [], subtasks: [], reminder_at: null,
}

beforeEach(() => { vi.clearAllMocks(); post.mockResolvedValue({ data: {} }); patch.mockResolvedValue({ data: {} }) })

describe('form validation', () => {
  it('login rejects empty/invalid input without calling the API', async () => {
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
})

describe('task creation', () => {
  it('blocks an empty title', async () => {
    render(<QuickAdd />)
    await userEvent.click(screen.getByRole('button', { name: /^add$/i }))
    expect(screen.getByRole('alert')).toHaveTextContent(/enter a task title/i)
    expect(post).not.toHaveBeenCalled()
  })
  it('posts the task with chosen options and refreshes data', async () => {
    render(<QuickAdd defaultList="l1" defaultDate="2030-01-10" />)
    await userEvent.type(screen.getByLabelText('Task title'), '  Buy milk ')
    await userEvent.selectOptions(screen.getByLabelText('Priority'), '2')
    await userEvent.click(screen.getByRole('button', { name: /^add$/i }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('/tasks/', { title: 'Buy milk', priority: 2, list: 'l1', due_date: '2030-01-10' }))
    expect(bump).toHaveBeenCalled()
  })
})

describe('task row accessibility', () => {
  it('has no interactive control nested inside another', () => {
    const { container } = render(<TaskRow task={task} />)
    const nested = container.querySelectorAll('button button, [role="button"] button, button [role="button"]')
    expect(nested).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Open task: Write report' })).toBeInTheDocument()
    expect(screen.getAllByRole('button')).toHaveLength(2) // complete + open
  })
})

describe('task completion', () => {
  it('completes a task via the checkbox and flags overdue', async () => {
    render(<TaskRow task={task} />)
    expect(screen.getByText('Yesterday')).toHaveClass('text-danger')
    await userEvent.click(screen.getByRole('button', { name: /complete "write report"/i }))
    await waitFor(() => expect(patch).toHaveBeenCalledWith('/tasks/t1/', { completed: true }))
    expect(bump).toHaveBeenCalled()
  })
  it('offers undo for completed tasks', async () => {
    render(<TaskRow task={{ ...task, completed: true }} />)
    await userEvent.click(screen.getByRole('button', { name: /mark "write report" incomplete/i }))
    await waitFor(() => expect(patch).toHaveBeenCalledWith('/tasks/t1/', { completed: false }))
  })
})
