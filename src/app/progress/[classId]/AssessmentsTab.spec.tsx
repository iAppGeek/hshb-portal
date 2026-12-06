import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { getAssessmentsForClass, type ProgressClass } from '@/db'

import AssessmentsTab from './AssessmentsTab'

vi.mock('@/db', () => ({ getAssessmentsForClass: vi.fn() }))
vi.mock('../work-actions', () => ({
  saveAssessmentAction: vi.fn(),
  deleteAssessmentAction: vi.fn(),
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

describe('AssessmentsTab', () => {
  it('lets the headteacher delete any test', async () => {
    vi.mocked(getAssessmentsForClass).mockResolvedValue([
      {
        id: 'a1',
        class_id: 'c1',
        title: 'Unit 1',
        kind: 'class_test',
        held_on: '2026-09-12',
        max_mark: 20,
        created_by: 'someone',
        created_at: '2026-09-12T10:00:00Z',
        marked: 0,
        absent: 0,
        average_percent: null,
      },
    ] as never)
    render(
      await AssessmentsTab({
        cls: CLASS,
        actor: { staffId: 'head', role: 'headteacher' },
        currentYearId: 'y',
        today: '2026-12-05',
        range: { min: '2026-09-01', max: '2026-12-05' },
        canRecord: true,
      }),
    )
    expect(screen.getByText('No marks yet')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Delete Unit 1' })).toBeTruthy()
  })
})
