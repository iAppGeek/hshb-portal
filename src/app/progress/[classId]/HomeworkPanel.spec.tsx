import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { deleteHomeworkAction, saveHomeworkAction } from '../work-actions'

import HomeworkPanel, { type HomeworkListItem } from './HomeworkPanel'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))
vi.mock('next/link', () => ({
  default: ({
    children,
    href,
  }: {
    children: React.ReactNode
    href: string
  }) => <a href={href}>{children}</a>,
}))
vi.mock('../work-actions', () => ({
  saveHomeworkAction: vi.fn(),
  deleteHomeworkAction: vi.fn(),
}))

const HW: HomeworkListItem = {
  id: 'h1',
  class_id: 'c1',
  title: 'Spelling',
  description: null,
  set_on: '2026-12-05',
  due_on: '2026-12-12',
  created_by: 'me',
  updated_by: null,
  created_at: '2026-12-05T10:00:00Z',
  updated_at: '2026-12-05T10:00:00Z',
  done: 7,
  marked: 9,
  expected: 10,
  can_delete: true,
}
const RANGE = { min: '2026-09-01', max: '2026-12-05' }

beforeEach(() => {
  vi.clearAllMocks()
})

describe('HomeworkPanel', () => {
  it('lists homework with how much was done and a link to mark it', () => {
    render(
      <HomeworkPanel
        classId="c1"
        homework={[HW]}
        canRecord
        range={RANGE}
        yearEnd="2027-08-31"
      />,
    )
    expect(screen.getByText('7 of 10 done')).toBeTruthy()
    expect(screen.getByText('Mark ▸').getAttribute('href')).toBe(
      '/progress/c1/homework/h1',
    )
  })

  it('sets homework, defaulting the set date to the latest allowed', async () => {
    vi.mocked(saveHomeworkAction).mockResolvedValue({ data: HW })
    render(
      <HomeworkPanel
        classId="c1"
        homework={[]}
        canRecord
        range={RANGE}
        yearEnd="2027-08-31"
      />,
    )
    expect(screen.getByText('No homework set yet.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Set homework' }))
    expect((screen.getByLabelText(/Set on/) as HTMLInputElement).value).toBe(
      '2026-12-05',
    )
    expect((screen.getByLabelText(/Due on/) as HTMLInputElement).max).toBe(
      '2027-08-31',
    )
    fireEvent.submit(
      screen
        .getAllByRole('button', { name: 'Set homework' })
        .at(-1)!
        .closest('form')!,
    )
    await waitFor(() => expect(refresh).toHaveBeenCalled())
    expect(saveHomeworkAction).toHaveBeenCalledWith(
      'c1',
      null,
      expect.any(FormData),
    )
  })

  it('deletes after confirming', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.mocked(deleteHomeworkAction).mockResolvedValue({ data: { id: 'h1' } })
    render(
      <HomeworkPanel
        classId="c1"
        homework={[HW]}
        canRecord
        range={RANGE}
        yearEnd="2027-08-31"
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Delete Spelling' }))
    await waitFor(() => expect(refresh).toHaveBeenCalled())
  })

  it('is view only without recording rights', () => {
    render(
      <HomeworkPanel
        classId="c1"
        homework={[{ ...HW, can_delete: false }]}
        canRecord={false}
        range={RANGE}
        yearEnd="2027-08-31"
      />,
    )
    expect(screen.queryByRole('button', { name: 'Set homework' })).toBeNull()
    expect(screen.getByText('View ▸')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Edit Spelling' })).toBeNull()
  })
})
