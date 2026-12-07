import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { requireSession, type Actor } from '@/auth/require'
import {
  getCurrentAcademicYear,
  getLessonPlanIdForClassDate,
  getProgressClass,
  type ProgressClass,
} from '@/db'

import LessonPage from './page'

vi.mock('@/auth/require', () => ({ requireSession: vi.fn() }))
vi.mock('@/db', () => ({
  getCurrentAcademicYear: vi.fn(),
  getLessonPlanIdForClassDate: vi.fn(),
  getProgressClass: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw new Error('NOT_FOUND')
  }),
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
// Each tab is its own server component with its own spec; here they only
// show what the page hands them.
vi.mock('./StudentsTab', () => ({
  default: (p: { date: string; canRecord: boolean }) => (
    <p>
      Students tab {p.date} {p.canRecord ? 'record' : 'view'}
    </p>
  ),
}))
vi.mock('./SummaryTab', () => ({ default: () => <p>Summary tab</p> }))
vi.mock('./HomeworkTab', () => ({ default: () => <p>Homework tab</p> }))
vi.mock('./AssessmentsTab', () => ({ default: () => <p>Tests tab</p> }))
vi.mock('./ActivityTab', () => ({ default: () => <p>Activity tab</p> }))

const YEAR = 'year-now'
const CLASS: ProgressClass = {
  id: 'c1',
  name: 'Alpha',
  year_group: 'Year 1',
  teacher_id: 'me',
  active: true,
  academic_year_id: YEAR,
  grading_scale: 'expectations',
  year: { code: '2026-27', start_date: '2026-09-01', end_date: '2027-08-31' },
}

function as(role: Actor['role'], staffId = 'me'): void {
  vi.mocked(requireSession).mockResolvedValue({
    staffId,
    role,
    name: null,
    email: '',
  })
}

function props(
  query: Record<string, string> = {},
): Parameters<typeof LessonPage>[0] {
  return {
    params: Promise.resolve({ classId: 'c1' }),
    searchParams: Promise.resolve(query),
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-05T12:00:00Z'))
  as('teacher')
  vi.mocked(getProgressClass).mockResolvedValue(CLASS)
  vi.mocked(getCurrentAcademicYear).mockResolvedValue({ id: YEAR } as never)
  vi.mocked(getLessonPlanIdForClassDate).mockResolvedValue(null)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('LessonPage', () => {
  it('opens on the Students tab for today, with the register link', async () => {
    render(await LessonPage(props()))
    expect(screen.getByText('Alpha · Progress')).toBeTruthy()
    expect(screen.getByText('Students tab 2026-12-05 record')).toBeTruthy()
    expect(screen.getByText('Register ▸').getAttribute('href')).toBe(
      '/attendance?classId=c1&date=2026-12-05',
    )
    expect(screen.getByText('Tests').getAttribute('href')).toBe(
      '/progress/c1?tab=assessments&date=2026-12-05',
    )
  })

  it('links to the day’s plan when there is one', async () => {
    vi.mocked(getLessonPlanIdForClassDate).mockResolvedValue('plan-1')
    render(await LessonPage(props({ date: '2026-11-28' })))
    expect(getLessonPlanIdForClassDate).toHaveBeenCalledWith('c1', '2026-11-28')
    expect(screen.getByText('Plan ▸').getAttribute('href')).toBe(
      '/lesson-plans/plan-1',
    )
    expect(screen.queryByText('Add plan ▸')).toBeNull()
  })

  it('offers to add a plan when there is none and the viewer can record', async () => {
    render(await LessonPage(props({ date: '2026-11-28' })))
    expect(screen.getByText('Add plan ▸').getAttribute('href')).toBe(
      '/lesson-plans/new?classId=c1&date=2026-11-28',
    )
    expect(screen.queryByText('Plan ▸')).toBeNull()
  })

  it('keeps a valid date and ignores one outside the year or in the future', async () => {
    render(await LessonPage(props({ date: '2026-11-28' })))
    expect(screen.getByText('Students tab 2026-11-28 record')).toBeTruthy()
    for (const date of ['2026-12-06', '2026-08-01', 'nonsense']) {
      render(await LessonPage(props({ date })))
    }
    expect(screen.getAllByText('Students tab 2026-12-05 record')).toHaveLength(
      3,
    )
  })

  it.each([
    ['summary', 'Summary tab'],
    ['homework', 'Homework tab'],
    ['assessments', 'Tests tab'],
    ['activity', 'Activity tab'],
  ])('shows the %s tab', async (tab, text) => {
    render(await LessonPage(props({ tab })))
    expect(screen.getByText(text)).toBeTruthy()
  })

  it("hides another teacher's class, and an unknown one", async () => {
    as('teacher', 'someone-else')
    await expect(LessonPage(props())).rejects.toThrow('NOT_FOUND')
    as('teacher')
    vi.mocked(getProgressClass).mockResolvedValue(null)
    await expect(LessonPage(props())).rejects.toThrow('NOT_FOUND')
  })

  it('is view only for the secretary', async () => {
    as('secretary', 'sec')
    render(await LessonPage(props()))
    expect(screen.getByText('Students tab 2026-12-05 view')).toBeTruthy()
    expect(screen.queryByText('Add plan ▸')).toBeNull()
  })

  it('stops at the year end for a past-year class', async () => {
    as('admin', 'adm')
    vi.mocked(getProgressClass).mockResolvedValue({
      ...CLASS,
      academic_year_id: 'old',
      year: {
        code: '2025-26',
        start_date: '2025-09-01',
        end_date: '2026-08-31',
      },
    })
    render(await LessonPage(props()))
    expect(screen.getByText('Students tab 2026-08-31 record')).toBeTruthy()
  })
})
