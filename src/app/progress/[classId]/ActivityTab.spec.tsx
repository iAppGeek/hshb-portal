import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  getBehaviourCategories,
  getClassStudentsInYear,
  getFeedRecorders,
  getProgressClass,
  getProgressFeed,
  getProgressSkills,
  type ProgressClass,
} from '@/db'

import { timelineEntry } from '../_components/fixtures'

import ActivityTab from './ActivityTab'

vi.mock('@/db', () => ({
  getBehaviourCategories: vi.fn(),
  getClassStudentsInYear: vi.fn(),
  getFeedRecorders: vi.fn(),
  getProgressClass: vi.fn(),
  getProgressFeed: vi.fn(),
  getProgressSkills: vi.fn(),
}))
vi.mock('../actions', () => ({}))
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

const STUDENT = '30000000-0000-0000-0000-000000000001'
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
  vi.mocked(getProgressFeed).mockResolvedValue(
    Array.from({ length: 51 }, (_, i) => timelineEntry({ id: `e${i}` })),
  )
  vi.mocked(getClassStudentsInYear).mockResolvedValue([
    { id: STUDENT, first_name: 'Eleni', last_name: 'P' },
  ])
  vi.mocked(getFeedRecorders).mockResolvedValue([
    { id: 'me', first_name: 'Tom', last_name: 'Teacher' },
  ])
  vi.mocked(getBehaviourCategories).mockResolvedValue([])
  vi.mocked(getProgressSkills).mockResolvedValue([])
  vi.mocked(getProgressClass).mockResolvedValue(CLASS)
})

describe('ActivityTab', () => {
  it('filters the class feed and pages it', async () => {
    render(
      await ActivityTab({
        cls: CLASS,
        actor: { staffId: 'me', role: 'teacher' },
        currentYearId: 'y',
        today: '2026-12-05',
        range: { min: '2026-09-01', max: '2026-12-05' },
        query: { type: 'skill_grade', student: STUDENT, page: '2' },
      }),
    )
    expect(getProgressFeed).toHaveBeenCalledWith({
      classId: 'c1',
      studentId: STUDENT,
      types: ['skill_grade'],
      from: undefined,
      to: undefined,
      recordedBy: undefined,
      limit: 51,
      offset: 50,
    })
    expect(screen.getAllByText('Eleni P')).toHaveLength(50)
    expect(screen.getByText('Older →').getAttribute('href')).toBe(
      `?type=skill_grade&student=${STUDENT}&tab=activity&page=3`,
    )
    expect(screen.getByText('← Newer').getAttribute('href')).toBe(
      `?type=skill_grade&student=${STUDENT}&tab=activity`,
    )
    expect(screen.getByRole('option', { name: 'Tom Teacher' })).toBeTruthy()
  })
})
