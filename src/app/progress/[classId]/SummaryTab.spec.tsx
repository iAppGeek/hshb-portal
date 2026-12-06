import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  getClassProgressSummary,
  getProgressSkills,
  getReviewPeriods,
  type ProgressClass,
} from '@/db'

import SummaryTab from './SummaryTab'

vi.mock('@/db', () => ({
  getClassProgressSummary: vi.fn(),
  getProgressSkills: vi.fn(),
  getReviewPeriods: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/progress/c1',
}))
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

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getReviewPeriods).mockResolvedValue([
    {
      id: 'p1',
      name: 'Autumn review',
      start_date: '2026-09-01',
      end_date: '2026-12-18',
    } as never,
  ])
  vi.mocked(getProgressSkills).mockResolvedValue([
    { id: 'r', name: 'Reading', active: true } as never,
    { id: 'old', name: 'Old skill', active: false } as never,
    { id: 'gone', name: 'Unused archived', active: false } as never,
  ])
  vi.mocked(getClassProgressSummary).mockResolvedValue([
    {
      student_id: 's1',
      first_name: 'Eleni',
      last_name: 'P',
      positive: 1,
      negative: 0,
      top_category: null,
      homework_done: 0,
      homework_counted: 0,
      grades: [
        { skill_id: 'old', grade: 2, scale: 'expectations', previous: null },
      ],
      last_test_percent: null,
      open_targets: 0,
      last_note: null,
    },
  ])
})

describe('SummaryTab', () => {
  it('sums up the chosen review period, with archived skills only if graded', async () => {
    render(
      await SummaryTab({
        cls: CLASS,
        today: '2026-12-05',
        query: { period: 'p1' },
      }),
    )
    expect(getClassProgressSummary).toHaveBeenCalledWith(
      'c1',
      '2026-09-01',
      '2026-12-18',
    )
    expect(screen.getByText('Reading')).toBeTruthy()
    expect(screen.getByText('Old skill')).toBeTruthy()
    expect(screen.queryByText('Unused archived')).toBeNull()
    expect(screen.getByText('Alpha · Autumn review')).toBeTruthy()
    expect(
      screen.getByRole('button', { name: 'Print class sheet' }),
    ).toBeTruthy()
  })

  it('defaults to the year so far', async () => {
    render(await SummaryTab({ cls: CLASS, today: '2026-12-05', query: {} }))
    expect(getClassProgressSummary).toHaveBeenCalledWith(
      'c1',
      '2026-09-01',
      '2026-12-05',
    )
  })
})
