import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('@/auth', () => ({
  auth: vi.fn(),
}))

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  redirect: vi.fn().mockImplementation((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`)
  }),
}))

vi.mock('@/db', () => ({
  getAllStaff: vi.fn(),
  getStaffAttendedCount: vi.fn(),
  getStaffAttendanceByDateRange: vi.fn(),
  getAttendanceByDateRange: vi.fn(),
  getRegistersByDateRange: vi.fn(),
  getEnrolmentsInRange: vi.fn(),
  getIncidentCountsByDateRange: vi.fn(),
  getWorstAttenders: vi.fn(),
  getCurrentAcademicYear: vi.fn(),
}))

vi.mock('./_components/ReportsModeSelector', () => ({
  default: vi.fn((props: Record<string, unknown>) => (
    <div data-testid="mode-selector" data-mode={props.mode} />
  )),
}))

vi.mock('./_components/DayReport', () => ({
  default: vi.fn(() => <div data-testid="day-report" />),
}))

vi.mock('./_components/PeriodReport', () => ({
  default: vi.fn(() => <div data-testid="period-report" />),
}))

import { auth } from '@/auth'
import {
  getAllStaff,
  getStaffAttendedCount,
  getStaffAttendanceByDateRange,
  getAttendanceByDateRange,
  getRegistersByDateRange,
  getEnrolmentsInRange,
  getIncidentCountsByDateRange,
  getWorstAttenders,
  getCurrentAcademicYear,
} from '@/db'

import DayReport from './_components/DayReport'
import PeriodReport from './_components/PeriodReport'
import ReportsPage, { PeriodReportSection } from './page'

const defaultSearchParams = Promise.resolve({})

/** The Suspense wrapping the period report in the page's element tree. */
function periodSection(page: any) {
  return page.props.children.find(
    (child: any) => child?.props?.fallback !== undefined,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(auth).mockResolvedValue({
    user: { role: 'admin', staffId: 'staff-1' },
  } as any)
  // Day mode defaults
  vi.mocked(getAllStaff).mockResolvedValue([])
  vi.mocked(getStaffAttendedCount).mockResolvedValue(0)
  vi.mocked(getAttendanceByDateRange).mockResolvedValue([])
  vi.mocked(getRegistersByDateRange).mockResolvedValue([])
  vi.mocked(getEnrolmentsInRange).mockResolvedValue([])
  // Range mode defaults
  vi.mocked(getStaffAttendanceByDateRange).mockResolvedValue([])
  vi.mocked(getIncidentCountsByDateRange).mockResolvedValue({
    medical: 0,
    behaviour: 0,
    other: 0,
    total: 0,
  })
  vi.mocked(getWorstAttenders).mockResolvedValue([])
})

describe('ReportsPage', () => {
  // ── Auth tests ──────────────────────────────────────────────────────────

  it('redirects to the login page when not authenticated', async () => {
    vi.mocked(auth).mockResolvedValue(null as any)

    await expect(
      ReportsPage({ searchParams: defaultSearchParams }),
    ).rejects.toThrow('NEXT_REDIRECT:/login')
  })

  it('redirects to dashboard when role is teacher', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: 'teacher', staffId: 'staff-1' },
    } as any)

    await expect(
      ReportsPage({ searchParams: defaultSearchParams }),
    ).rejects.toThrow('NEXT_REDIRECT:/dashboard')
  })

  it('does not redirect secretary (can access reports)', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: 'secretary', staffId: 'staff-1' },
    } as any)

    render(await ReportsPage({ searchParams: defaultSearchParams }))
    expect(screen.getByText('Reports & Analytics')).toBeTruthy()
  })

  // ── Mode selector ───────────────────────────────────────────────────────

  it('renders the mode selector', async () => {
    render(await ReportsPage({ searchParams: defaultSearchParams }))
    expect(screen.getByTestId('mode-selector')).toBeTruthy()
  })

  // ── Day mode ────────────────────────────────────────────────────────────

  it('defaults to day mode when no mode param', async () => {
    render(await ReportsPage({ searchParams: defaultSearchParams }))
    expect(screen.getByTestId('day-report')).toBeTruthy()
    expect(screen.queryByTestId('period-report')).toBeNull()
  })

  it('renders DayReport with mode=day', async () => {
    const searchParams = Promise.resolve({ mode: 'day', date: '2024-01-15' })
    render(await ReportsPage({ searchParams }))
    expect(screen.getByTestId('day-report')).toBeTruthy()
  })

  it('calls day-specific DB functions with selected date', async () => {
    const searchParams = Promise.resolve({ mode: 'day', date: '2024-01-15' })
    render(await ReportsPage({ searchParams }))
    expect(getAttendanceByDateRange).toHaveBeenCalledWith(
      '2024-01-15',
      '2024-01-15',
    )
    expect(getEnrolmentsInRange).toHaveBeenCalledWith(
      '2024-01-15',
      '2024-01-15',
    )
    expect(getStaffAttendedCount).toHaveBeenCalledWith('2024-01-15')
    expect(getWorstAttenders).not.toHaveBeenCalled()
  })

  // ── Month mode ──────────────────────────────────────────────────────────
  // PeriodReport's data now loads in the async PeriodReportSection, streamed
  // behind a Suspense boundary — RTL's render() can't resolve that on the
  // client, so (like DashboardStats) we call it directly here and cover the
  // page-level mode switch (day vs. period) via the returned element tree.

  it('picks PeriodReportSection (not DayReport) in month mode', async () => {
    const searchParams = Promise.resolve({ mode: 'month', month: '2024-03' })
    const page = (await ReportsPage({ searchParams })) as any
    const suspense = periodSection(page)
    expect(suspense.props.children.type).toBe(PeriodReportSection)
  })

  it('renders PeriodReport in month mode', async () => {
    render(
      await PeriodReportSection({
        startDate: '2024-03-01',
        endDate: '2024-03-31',
      }),
    )
    expect(screen.getByTestId('period-report')).toBeTruthy()
    expect(vi.mocked(PeriodReport).mock.calls[0][0].worstAttenders).toEqual([])
  })

  it('calls range DB functions with first/last day of month', async () => {
    await PeriodReportSection({
      startDate: '2024-03-01',
      endDate: '2024-03-31',
    })

    expect(getStaffAttendanceByDateRange).toHaveBeenCalledWith(
      '2024-03-01',
      '2024-03-31',
    )
    expect(getAttendanceByDateRange).toHaveBeenCalledWith(
      '2024-03-01',
      '2024-03-31',
    )
    expect(getIncidentCountsByDateRange).toHaveBeenCalledWith(
      '2024-03-01',
      '2024-03-31',
    )
    expect(getWorstAttenders).toHaveBeenCalledWith('2024-03-01', '2024-03-31')
  })

  // ── Range mode ──────────────────────────────────────────────────────────

  it('picks PeriodReportSection (not DayReport) in range mode', async () => {
    const searchParams = Promise.resolve({
      mode: 'range',
      from: '2024-03-01',
      to: '2024-03-15',
    })
    const page = (await ReportsPage({ searchParams })) as any
    const suspense = periodSection(page)
    expect(suspense.props.children.type).toBe(PeriodReportSection)
  })

  it('renders PeriodReport in range mode', async () => {
    render(
      await PeriodReportSection({
        startDate: '2024-03-01',
        endDate: '2024-03-15',
      }),
    )
    expect(screen.getByTestId('period-report')).toBeTruthy()
    expect(getWorstAttenders).toHaveBeenCalledWith('2024-03-01', '2024-03-15')
  })

  it('calls range DB functions with from/to params', async () => {
    await PeriodReportSection({
      startDate: '2024-03-01',
      endDate: '2024-03-15',
    })
    expect(getStaffAttendanceByDateRange).toHaveBeenCalledWith(
      '2024-03-01',
      '2024-03-15',
    )
    expect(getAttendanceByDateRange).toHaveBeenCalledWith(
      '2024-03-01',
      '2024-03-15',
    )
    expect(getWorstAttenders).toHaveBeenCalledWith('2024-03-01', '2024-03-15')
  })

  // ── Mode selector receives correct props ────────────────────────────────

  it('passes mode=day to selector by default', async () => {
    render(await ReportsPage({ searchParams: defaultSearchParams }))
    const selector = screen.getByTestId('mode-selector')
    expect(selector.getAttribute('data-mode')).toBe('day')
  })

  it('passes mode=month to selector', async () => {
    const searchParams = Promise.resolve({ mode: 'month', month: '2024-03' })
    render(await ReportsPage({ searchParams }))
    const selector = screen.getByTestId('mode-selector')
    expect(selector.getAttribute('data-mode')).toBe('month')
  })

  it('takes school days in period mode from the registers taken', async () => {
    vi.mocked(getRegistersByDateRange).mockResolvedValue([
      {
        classId: 'c1',
        date: '2024-01-10',
        createdAt: '2024-01-10T09:00:00Z',
        updatedAt: '2024-01-10T09:00:00Z',
      },
    ])
    render(
      await PeriodReportSection({
        startDate: '2024-01-01',
        endDate: '2024-01-31',
      }),
    )
    const props = vi.mocked(PeriodReport).mock.calls[0][0]
    expect(props.totalSchoolDays).toBe(1)
    expect(props.schoolDayDates.map((d) => d.date)).toEqual(['2024-01-10'])
  })

  describe('class order', () => {
    // Alpha isn't a stage name, so it sorts by its year group (1), before GCSE.
    const enrolments = [
      { id: 'alevel', name: 'A Level', yearGroup: 'A Level' },
      { id: 'alpha', name: 'Alpha', yearGroup: '1' },
      { id: 'gcse', name: 'GCSE I', yearGroup: 'GCSE' },
    ].map((cls) => ({
      classId: cls.id,
      studentId: `student-${cls.id}`,
      startDate: '2024-01-01',
      endDate: null,
      class: { ...cls, yearCode: '2023-24', active: true },
    }))

    beforeEach(() => {
      vi.mocked(getEnrolmentsInRange).mockResolvedValue(enrolments)
    })

    it('sorts a non-stage class by its year group in day mode', async () => {
      const searchParams = Promise.resolve({ mode: 'day', date: '2024-01-15' })
      render(await ReportsPage({ searchParams }))
      const props = vi.mocked(DayReport).mock.calls[0][0]
      expect(props.enrolmentByClass.map((c) => c.name)).toEqual([
        'Alpha',
        'GCSE I',
        'A Level',
      ])
    })

    it('sorts a non-stage class by its year group in period mode', async () => {
      render(
        await PeriodReportSection({
          startDate: '2024-01-01',
          endDate: '2024-01-31',
        }),
      )
      const props = vi.mocked(PeriodReport).mock.calls[0][0]
      expect(props.classSummary.map((c) => c.name)).toEqual([
        'Alpha',
        'GCSE I',
        'A Level',
      ])
    })
  })

  // ── Academic year mode ──────────────────────────────────────────────────

  describe('academic year mode', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-12-02T12:00:00Z'))
      vi.mocked(getCurrentAcademicYear).mockResolvedValue({
        id: 'y1',
        code: '2026-27',
        start_date: '2026-09-01',
        end_date: '2027-08-31',
        is_current: true,
      } as any)
    })
    afterEach(() => {
      vi.useRealTimers()
    })

    it('reports from the start of the academic year to today', async () => {
      const searchParams = Promise.resolve({ mode: 'year' })
      const page = (await ReportsPage({ searchParams })) as any
      const section = periodSection(page).props.children
      expect(section.type).toBe(PeriodReportSection)
      expect(section.props).toEqual({
        startDate: '2026-09-01',
        endDate: '2026-12-02',
      })
      render(page)
      expect(
        screen.getByText('Academic year 2026-27 · 1 Sept 2026 – 2 Dec 2026'),
      ).toBeTruthy()
      expect(
        screen.getByTestId('mode-selector').getAttribute('data-mode'),
      ).toBe('year')
    })

    it('stops at the last day of a year that has ended', async () => {
      vi.mocked(getCurrentAcademicYear).mockResolvedValue({
        id: 'y0',
        code: '2025-26',
        start_date: '2025-09-01',
        end_date: '2026-08-31',
        is_current: true,
      } as any)
      const page = (await ReportsPage({
        searchParams: Promise.resolve({ mode: 'year' }),
      })) as any
      expect(periodSection(page).props.children.props.endDate).toBe(
        '2026-08-31',
      )
    })
  })

  // ── Full attendance report link ────────────────────────────────────────

  it('links to the full attendance report for the selected range', async () => {
    const searchParams = Promise.resolve({
      mode: 'range',
      from: '2024-03-01',
      to: '2024-03-15',
    })
    render(await ReportsPage({ searchParams }))
    const link = screen.getByRole('link', { name: 'Open full report' })
    expect(link.getAttribute('href')).toBe(
      '/reports/full-attendance?from=2024-03-01&to=2024-03-15',
    )
  })

  it('has no full report link in day mode', async () => {
    render(await ReportsPage({ searchParams: defaultSearchParams }))
    expect(screen.queryByRole('link', { name: 'Open full report' })).toBeNull()
  })
})
