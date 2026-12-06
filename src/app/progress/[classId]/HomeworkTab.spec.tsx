import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { getHomeworkForClass, type ProgressClass } from '@/db'

import HomeworkTab from './HomeworkTab'

vi.mock('@/db', () => ({ getHomeworkForClass: vi.fn() }))
vi.mock('../work-actions', () => ({
  saveHomeworkAction: vi.fn(),
  deleteHomeworkAction: vi.fn(),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('next/link', () => ({
  default: ({
    children,
    href,
  }: {
    children: React.ReactNode
    href: string
  }) => <a href={href}>{children}</a>,
}))

const CLASS: ProgressClass = {
  id: 'c1',
  name: 'Alpha',
  year_group: 'Year 1',
  teacher_id: 'me',
  active: true,
  academic_year_id: 'y',
  grading_scale: 'expectations',
  year: { code: '2026-27', start_date: '2026-09-01', end_date: '2027-08-31' },
}

function hw(
  id: string,
  createdBy: string,
  setOn: string,
): Record<string, unknown> {
  return {
    id,
    class_id: 'c1',
    title: `HW ${id}`,
    description: null,
    set_on: setOn,
    due_on: setOn,
    created_by: createdBy,
    created_at: `${setOn}T10:00:00Z`,
    done: 0,
    marked: 0,
    expected: 2,
  }
}

describe('HomeworkTab', () => {
  it('lets a teacher delete only their own recent homework', async () => {
    vi.mocked(getHomeworkForClass).mockResolvedValue([
      hw('mine', 'me', '2026-12-01'),
      hw('old', 'me', '2026-10-01'),
      hw('theirs', 'admin', '2026-12-01'),
    ] as never)
    render(
      await HomeworkTab({
        cls: CLASS,
        actor: { staffId: 'me', role: 'teacher' },
        currentYearId: 'y',
        today: '2026-12-05',
        range: { min: '2026-09-01', max: '2026-12-05' },
        canRecord: true,
      }),
    )
    expect(screen.getByRole('button', { name: 'Delete HW mine' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Delete HW old' })).toBeNull()
    expect(
      screen.queryByRole('button', { name: 'Delete HW theirs' }),
    ).toBeNull()
  })
})
