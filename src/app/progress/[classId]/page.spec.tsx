import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { requireSession, type Actor } from '@/auth/require'
import {
  getBehaviourCategories,
  getClassRosterOn,
  getCurrentAcademicYear,
  getPointTotalsForDate,
  getProgressClass,
  getProgressFeed,
  getProgressSkills,
  type ProgressClass,
} from '@/db'

import LessonPage from './page'

vi.mock('@/auth/require', () => ({ requireSession: vi.fn() }))
vi.mock('@/db', () => ({
  getBehaviourCategories: vi.fn(),
  getClassRosterOn: vi.fn(),
  getCurrentAcademicYear: vi.fn(),
  getPointTotalsForDate: vi.fn(),
  getProgressClass: vi.fn(),
  getProgressFeed: vi.fn(),
  getProgressSkills: vi.fn(),
}))
vi.mock('../actions', () => ({
  awardPointsAction: vi.fn(),
  undoEntriesAction: vi.fn(),
  recordGradeAction: vi.fn(),
  addNoteAction: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw new Error('NOT_FOUND')
  }),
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

function props(date?: string): Parameters<typeof LessonPage>[0] {
  return {
    params: Promise.resolve({ classId: 'c1' }),
    searchParams: Promise.resolve(date ? { date } : {}),
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-05T12:00:00Z'))
  as('teacher')
  vi.mocked(getProgressClass).mockResolvedValue(CLASS)
  vi.mocked(getCurrentAcademicYear).mockResolvedValue({ id: YEAR } as never)
  vi.mocked(getClassRosterOn).mockResolvedValue([
    {
      id: 's1',
      first_name: 'Eleni',
      last_name: 'Papadopoulou',
      date_of_birth: '2016-12-05',
      allergies: 'Nuts',
      photo_video_consent: true,
      may_leave_unaccompanied: false,
    },
  ])
  vi.mocked(getPointTotalsForDate).mockResolvedValue([
    { student_id: 's1', positive: 4, negative: 1 },
  ])
  vi.mocked(getBehaviourCategories).mockResolvedValue([])
  vi.mocked(getProgressSkills).mockResolvedValue([])
  vi.mocked(getProgressFeed).mockResolvedValue([])
})

afterEach(() => {
  vi.useRealTimers()
})

describe('LessonPage', () => {
  it('shows the class for today with its alerts and tiles', async () => {
    render(await LessonPage(props()))
    expect(screen.getByText('Alpha · Progress')).toBeTruthy()
    expect(
      (screen.getByLabelText('Recording for') as HTMLInputElement).value,
    ).toBe('2026-12-05')
    expect(screen.queryByRole('note')).toBeNull()
    expect(screen.getByText('Allergies 1')).toBeTruthy()
    expect(screen.getByText('Birthdays 1')).toBeTruthy()
    expect(screen.getByLabelText('4 positive')).toBeTruthy()
    expect(screen.getByText('Register ▸').getAttribute('href')).toBe(
      '/attendance?classId=c1&date=2026-12-05',
    )
    expect(getClassRosterOn).toHaveBeenCalledWith('c1', '2026-12-05')
    expect(getProgressFeed).toHaveBeenCalledWith(
      expect.objectContaining({
        classId: 'c1',
        from: '2026-12-05',
        to: '2026-12-05',
      }),
    )
  })

  it('warns when recording for a day other than today', async () => {
    render(await LessonPage(props('2026-11-28')))
    expect(screen.getByRole('note').textContent).toContain(
      'Saturday 28 November',
    )
    expect(getClassRosterOn).toHaveBeenCalledWith('c1', '2026-11-28')
  })

  it('ignores a date outside the year or in the future', async () => {
    for (const date of ['2026-12-06', '2026-08-01', 'nonsense']) {
      vi.mocked(getClassRosterOn).mockClear()
      render(await LessonPage(props(date)))
      expect(getClassRosterOn).toHaveBeenCalledWith('c1', '2026-12-05')
    }
  })

  it("hides another teacher's class", async () => {
    as('teacher', 'someone-else')
    await expect(LessonPage(props())).rejects.toThrow('NOT_FOUND')
  })

  it('hides an unknown class', async () => {
    vi.mocked(getProgressClass).mockResolvedValue(null)
    await expect(LessonPage(props())).rejects.toThrow('NOT_FOUND')
  })

  it('is view only for the secretary', async () => {
    as('secretary', 'sec')
    render(await LessonPage(props()))
    expect(screen.getByText('View only')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Whole class' })).toBeNull()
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
    expect(getClassRosterOn).toHaveBeenCalledWith('c1', '2026-08-31')
    expect(screen.getByRole('button', { name: 'Whole class' })).toBeTruthy()
  })
})
