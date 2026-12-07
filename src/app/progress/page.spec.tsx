import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { requireRouteAccess, type Actor } from '@/auth/require'
import {
  getAcademicYears,
  getClassesByTeacher,
  getCurrentAcademicYear,
  getProgressOverview,
  getReviewPeriods,
  type ProgressOverviewRow,
} from '@/db'

import { resolveSchoolFeed } from './schoolFeed'
import ProgressPage from './page'

vi.mock('./schoolFeed', () => ({ resolveSchoolFeed: vi.fn() }))
vi.mock('./SchoolActivity', () => ({
  default: () => <p>School activity</p>,
}))
vi.mock('@/auth/require', () => ({ requireRouteAccess: vi.fn() }))
vi.mock('@/db', () => ({
  getAcademicYears: vi.fn(),
  getClassesByTeacher: vi.fn(),
  getCurrentAcademicYear: vi.fn(),
  getProgressOverview: vi.fn(),
  getReviewPeriods: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`)
  }),
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/progress',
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

const CURRENT = {
  id: 'y-now',
  code: '2026-27',
  start_date: '2026-09-01',
  end_date: '2027-08-31',
}
const PAST = {
  id: 'y-past',
  code: '2025-26',
  start_date: '2025-09-01',
  end_date: '2026-08-31',
}

function overviewRow(name: string): ProgressOverviewRow {
  return {
    class_id: name.toLowerCase(),
    class_name: name,
    year_group: 'Year 1',
    teacher: { first_name: 'Tom', last_name: 'Teacher', display_name: null },
    active: true,
    students: 2,
    positive: 3,
    negative: 1,
    homework_set: 2,
    homework_marked: 1,
    tests: 1,
    graded_percent: 50,
    last_entry_at: null,
  }
}

function cls(id: string, name: string): Record<string, unknown> {
  return {
    id,
    name,
    year_group: 'Year 1',
    active: true,
    student_count: 2,
    teacher: { first_name: 'Tom', last_name: 'Teacher', display_name: null },
  }
}

function as(role: Actor['role']): void {
  vi.mocked(requireRouteAccess).mockResolvedValue({
    staffId: 'me',
    role,
    name: null,
    email: '',
  })
}

function params(
  year?: string,
  extra: Record<string, string> = {},
): { searchParams: Promise<Record<string, string>> } {
  return {
    searchParams: Promise.resolve(year ? { year, ...extra } : { ...extra }),
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getCurrentAcademicYear).mockResolvedValue(CURRENT as never)
  vi.mocked(getAcademicYears).mockResolvedValue([CURRENT, PAST] as never)
  vi.mocked(getReviewPeriods).mockResolvedValue([])
  vi.mocked(getProgressOverview).mockResolvedValue([])
})

describe('ProgressPage', () => {
  it('takes a teacher with one class straight to it', async () => {
    as('teacher')
    vi.mocked(getClassesByTeacher).mockResolvedValue([
      cls('a', 'Alpha'),
    ] as never)
    await expect(ProgressPage(params())).rejects.toThrow('REDIRECT:/progress/a')
  })

  it('lists a teacher’s classes when they have several, without settings', async () => {
    as('teacher')
    vi.mocked(getClassesByTeacher).mockResolvedValue([
      cls('a', 'Alpha'),
      cls('b', 'Beta'),
    ] as never)
    render(await ProgressPage(params()))
    expect(screen.getByText('Alpha').closest('a')?.getAttribute('href')).toBe(
      '/progress/a',
    )
    expect(screen.getByText('Beta')).toBeTruthy()
    expect(screen.queryByText('Settings')).toBeNull()
    expect(getProgressOverview).not.toHaveBeenCalled()
  })

  it('says so when a teacher has no classes', async () => {
    as('teacher')
    vi.mocked(getClassesByTeacher).mockResolvedValue([])
    render(await ProgressPage(params()))
    expect(screen.getByText('No classes to show.')).toBeTruthy()
  })

  it('shows admin and headteacher the year’s overview and their links', async () => {
    as('headteacher')
    vi.mocked(getProgressOverview).mockResolvedValue([overviewRow('Gamma')])
    render(await ProgressPage(params(PAST.id)))
    expect(getProgressOverview).toHaveBeenCalledWith(
      PAST.id,
      '2025-09-01',
      '2026-08-31',
    )
    expect(getReviewPeriods).toHaveBeenCalledWith(PAST.id)
    expect(screen.getByLabelText('Academic year')).toBeTruthy()
    expect(screen.getByLabelText('Period')).toBeTruthy()
    expect(screen.getByText('Gamma').getAttribute('href')).toBe(
      '/progress/gamma',
    )
    expect(screen.getByText('Settings').getAttribute('href')).toBe(
      '/progress/settings',
    )
    expect(screen.getByText('Activity').getAttribute('href')).toBe(
      '/progress?view=activity',
    )
    expect(screen.getByText('Change log').getAttribute('href')).toBe(
      '/progress/changes',
    )
  })

  it('uses the chosen review period', async () => {
    as('admin')
    vi.mocked(getReviewPeriods).mockResolvedValue([
      {
        id: 'p1',
        name: 'Autumn',
        start_date: '2026-09-01',
        end_date: '2026-12-18',
      },
    ] as never)
    render(await ProgressPage(params(CURRENT.id, { period: 'p1' })))
    expect(getProgressOverview).toHaveBeenCalledWith(
      CURRENT.id,
      '2026-09-01',
      '2026-12-18',
    )
  })

  it('keeps the secretary on the current year, with no settings or change log', async () => {
    as('secretary')
    vi.mocked(getProgressOverview).mockResolvedValue([overviewRow('Alpha')])
    render(await ProgressPage(params(PAST.id)))
    expect(getProgressOverview).toHaveBeenCalledWith(
      CURRENT.id,
      expect.any(String),
      expect.any(String),
    )
    expect(screen.getByText('Alpha')).toBeTruthy()
    expect(screen.queryByLabelText('Academic year')).toBeNull()
    expect(screen.queryByText('Settings')).toBeNull()
    expect(screen.queryByText('Change log')).toBeNull()
    expect(screen.queryByText('Activity')).toBeNull()
  })

  it('shows admin and headteacher the school feed for view=activity', async () => {
    as('admin')
    vi.mocked(resolveSchoolFeed).mockResolvedValue({
      year: CURRENT,
    } as never)
    render(await ProgressPage(params(undefined, { view: 'activity' })))
    expect(screen.getByText('School activity')).toBeTruthy()
    expect(getProgressOverview).not.toHaveBeenCalled()
  })

  it('ignores view=activity for the secretary', async () => {
    as('secretary')
    render(await ProgressPage(params(undefined, { view: 'activity' })))
    expect(resolveSchoolFeed).not.toHaveBeenCalled()
    expect(getProgressOverview).toHaveBeenCalled()
  })
})
