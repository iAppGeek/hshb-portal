import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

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
  getStaffWorkingBetween: vi.fn(),
  getStaffAttendedCount: vi.fn(),
  getStaffAttendanceByDateRange: vi.fn(),
  getAttendanceByDateRange: vi.fn(),
  getRegistersByDateRange: vi.fn(),
  getEnrolmentsInRange: vi.fn(),
  getIncidentCountsByDateRange: vi.fn(),
  getWorstAttenders: vi.fn(),
  getAcademicYears: vi.fn(),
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
  getStaffWorkingBetween,
  getStaffAttendedCount,
  getStaffAttendanceByDateRange,
  getAttendanceByDateRange,
  getRegistersByDateRange,
  getEnrolmentsInRange,
  getIncidentCountsByDateRange,
  getWorstAttenders,
  getAcademicYears,
} from '@/db'

import CalculationHelp from './_components/CalculationHelp'
import DayReport from './_components/DayReport'
import PeriodReport from './_components/PeriodReport'
import ReportsPage, { PeriodReportSection } from './page'

const defaultSearchParams = Promise.resolve({})

/** Taps a help button and returns the explanation it opens. */
function openHelp(name: string): HTMLElement {
  const button = screen.getByRole('button', { name })
  fireEvent.click(button)
  return document.getElementById(button.getAttribute('aria-describedby')!)!
}

/** The first element of `type` in a server component's element tree. */
function findElement(node: any, type: unknown): any {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findElement(child, type)
      if (found) return found
    }
    return null
  }
  if (!node || typeof node !== 'object') return null
  if (node.type === type) return node
  return findElement(node.props?.children, type)
}

function academicYear(
  code: string,
  start: string,
  end: string,
  isCurrent: boolean,
) {
  return {
    id: code,
    code,
    start_date: start,
    end_date: end,
    is_current: isCurrent,
  } as any
}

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
  vi.mocked(getStaffWorkingBetween).mockResolvedValue([])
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
    // Only staff working that day: not yet started or already left is out.
    expect(getStaffWorkingBetween).toHaveBeenCalledWith(
      '2024-01-15',
      '2024-01-15',
    )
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
    // Anyone who worked at least one day of the period.
    expect(getStaffWorkingBetween).toHaveBeenCalledWith(
      '2024-03-01',
      '2024-03-31',
    )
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

  it('ranks staff by the share of their own possible days worked', async () => {
    const days = ['2024-03-02', '2024-03-09', '2024-03-16', '2024-03-23']
    const member = (id: string, name: string, startedOn: string): unknown => ({
      id,
      first_name: name,
      last_name: 'Teacher',
      display_name: null,
      role: 'teacher',
      employments: [{ started_on: startedOn, left_on: null }],
    })
    vi.mocked(getStaffWorkingBetween).mockResolvedValue([
      member('long', 'Lou', '2020-09-01'),
      member('new', 'Nia', '2024-03-16'),
    ] as never)
    // Lou: 3 of 4 days. Nia started on the third, and worked both of hers.
    vi.mocked(getStaffAttendanceByDateRange).mockResolvedValue([
      ...days.slice(0, 3).map((date) => ({ staff_id: 'long', date })),
      ...days.slice(2).map((date) => ({ staff_id: 'new', date })),
    ] as never)

    const section = (await PeriodReportSection({
      startDate: '2024-03-01',
      endDate: '2024-03-31',
    })) as React.ReactElement<{
      staffDaysWorked: {
        name: string
        daysWorked: number
        possibleDays: number
      }[]
    }>

    expect(
      section.props.staffDaysWorked.map((r) => [r.daysWorked, r.possibleDays]),
    ).toEqual([
      [2, 2],
      [3, 4],
    ])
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
      vi.mocked(getAcademicYears).mockResolvedValue([
        academicYear('2025-26', '2025-09-01', '2026-08-31', false),
        academicYear('2026-27', '2026-09-01', '2027-08-31', true),
      ])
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
      vi.mocked(getAcademicYears).mockResolvedValue([
        academicYear('2025-26', '2025-09-01', '2026-08-31', true),
      ])
      const page = (await ReportsPage({
        searchParams: Promise.resolve({ mode: 'year' }),
      })) as any
      expect(periodSection(page).props.children.props.endDate).toBe(
        '2026-08-31',
      )
    })

    // A year that can't be shown must not take the whole page down: the
    // header and period picker stay, with the reason in place of the report.
    async function renderYearError(): Promise<HTMLElement> {
      const page = (await ReportsPage({
        searchParams: Promise.resolve({ mode: 'year' }),
      })) as any
      expect(periodSection(page)).toBeUndefined()
      render(page)
      expect(screen.getByText('Reports & Analytics')).toBeTruthy()
      expect(screen.getByText('This academic year')).toBeTruthy()
      expect(
        screen.getByTestId('mode-selector').getAttribute('data-mode'),
      ).toBe('year')
      expect(
        screen.queryByRole('link', { name: 'Open full report' }),
      ).toBeNull()
      const alert = screen.getByRole('alert')
      expect(alert.textContent).toContain('This academic year can’t be shown')
      return alert
    }

    it('shows an error when no academic year is current', async () => {
      vi.mocked(getAcademicYears).mockResolvedValue([
        academicYear('2025-26', '2025-09-01', '2026-08-31', false),
      ])
      const alert = await renderYearError()
      expect(alert.textContent).toContain(
        'No academic year is marked as current. An admin can mark one under Admin → Academic years.',
      )
    })

    it('shows an error when the current academic year has not started', async () => {
      vi.mocked(getAcademicYears).mockResolvedValue([
        academicYear('2027-28', '2027-09-01', '2028-08-31', true),
      ])
      const alert = await renderYearError()
      expect(alert.textContent).toContain(
        'Academic year 2027-28 starts on 1 Sept 2027, so there is nothing to report yet.',
      )
    })

    it('shows and logs an error when the academic year cannot be loaded', async () => {
      const consoleError = vi
        .spyOn(console, 'error')
        .mockImplementation(() => {})
      vi.mocked(getAcademicYears).mockRejectedValue(
        new Error('connection refused'),
      )
      const alert = await renderYearError()
      expect(alert.textContent).toContain(
        'The academic year could not be loaded. Try again, or choose another period.',
      )
      expect(consoleError).toHaveBeenCalledWith('[reports.academicYear]', {
        message: 'connection refused',
      })
      consoleError.mockRestore()
    })
  })

  // ── A period whose data fails to load ──────────────────────────────────

  it('shows and logs an error, not a broken page, when a period fails to load', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(getAttendanceByDateRange).mockRejectedValue(
      new Error('statement timeout'),
    )
    render(
      await PeriodReportSection({
        startDate: '2026-09-01',
        endDate: '2026-12-02',
      }),
    )
    expect(screen.queryByTestId('period-report')).toBeNull()
    expect(screen.getByRole('alert').textContent).toBe(
      'This report could not be loadedTry again, or choose a shorter period.',
    )
    expect(consoleError).toHaveBeenCalledWith('[reports.period]', {
      message: 'statement timeout',
      startDate: '2026-09-01',
      endDate: '2026-12-02',
    })
    consoleError.mockRestore()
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

  it('explains how the full report’s attendance % is worked out', async () => {
    // The page's period section suspends, so render the card's help alone.
    const page = await ReportsPage({
      searchParams: Promise.resolve({
        mode: 'range',
        from: '2024-03-01',
        to: '2024-03-15',
      }),
    })
    render(findElement(page, CalculationHelp))
    const help = openHelp('How the full report’s attendance % is worked out')
    expect(help.textContent).toContain(
      'Attendance % = sessions attended ÷ sessions possible.',
    )
    expect(help.textContent).toContain(
      'It leaves out students who have left, test classes, registers not taken on a Wednesday or Saturday, and Wednesday registers for Nursery to Year 2, so its figures can differ from the summary below.',
    )
  })

  it('explains how the day’s staff and student percentages are worked out', async () => {
    render(await ReportsPage({ searchParams: defaultSearchParams }))
    const { stats } = vi.mocked(DayReport).mock.calls[0][0]
    render(
      <>
        {stats[0].help}
        {stats[1].help}
      </>,
    )
    expect(openHelp('How staff attendance % is worked out').textContent).toBe(
      'Staff attendance % = staff who signed in on this day ÷ teaching staff (teachers and the headteacher).',
    )
    expect(
      openHelp('How student attendance % is worked out').textContent,
    ).toContain(
      'Student attendance % = students marked present or late ÷ students enrolled in a class on this day.',
    )
  })

  it('has no full report link in day mode', async () => {
    render(await ReportsPage({ searchParams: defaultSearchParams }))
    expect(screen.queryByRole('link', { name: 'Open full report' })).toBeNull()
  })
})
