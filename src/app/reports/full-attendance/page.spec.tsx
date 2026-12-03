import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('@/auth', () => ({ auth: vi.fn() }))

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  redirect: vi.fn().mockImplementation((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`)
  }),
}))

vi.mock('@/db', () => ({
  getReportClasses: vi.fn(),
  getFullAttendanceReport: vi.fn(),
}))

vi.mock('@/components/attendance-report/FullAttendanceReport', () => ({
  default: vi.fn(() => <div data-testid="report" />),
}))

import { auth } from '@/auth'
import { getFullAttendanceReport, getReportClasses } from '@/db'
import FullAttendanceReport from '@/components/attendance-report/FullAttendanceReport'

import FullAttendanceReportPage, { generateMetadata } from './page'

const emptyData = {
  classes: [],
  classDays: [],
  students: [],
  schoolDays: [],
  totals: {
    possible: 0,
    attended: 0,
    wedPossible: 0,
    wedAttended: 0,
    satPossible: 0,
    satAttended: 0,
    wedDays: 0,
    satDays: 0,
    students: 0,
    leavers: 0,
    late: 0,
    unmarked: 0,
    registersExpected: 0,
    registersTaken: 0,
    wedRegistersExpected: 0,
    wedRegistersTaken: 0,
    satRegistersExpected: 0,
    satRegistersTaken: 0,
  },
  ranked: [],
  anomalies: [],
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-02T12:00:00Z'))
  vi.mocked(auth).mockResolvedValue({
    user: { role: 'headteacher', staffId: 'staff-1' },
  } as any)
  vi.mocked(getReportClasses).mockResolvedValue([
    {
      id: 'y3',
      name: 'Year 3',
      yearGroup: '3',
      roomNumber: null,
      active: true,
      teacher: null,
      academicYearCode: '2026-27',
    },
    {
      id: 't',
      name: 'Test',
      yearGroup: 'Test',
      roomNumber: null,
      active: true,
      teacher: null,
      academicYearCode: '2026-27',
    },
  ])
  vi.mocked(getFullAttendanceReport).mockResolvedValue(emptyData)
})

const params = (p: Record<string, string>) => ({
  searchParams: Promise.resolve(p),
})

describe('FullAttendanceReportPage', () => {
  it('is only for staff who can see reports', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: 'teacher', staffId: 'staff-1' },
    } as any)
    await expect(
      FullAttendanceReportPage(
        params({ from: '2026-09-01', to: '2026-12-02' }),
      ),
    ).rejects.toThrow('NEXT_REDIRECT:/dashboard')
  })

  it('reports on the range, ending today at the latest', async () => {
    render(
      await FullAttendanceReportPage(
        params({ from: '2026-09-01', to: '2027-08-31' }),
      ),
    )
    expect(getReportClasses).toHaveBeenCalledWith('2026-09-01', '2026-12-02')
    expect(getFullAttendanceReport).toHaveBeenCalledWith({
      from: '2026-09-01',
      to: '2026-12-02',
      classIds: ['y3'],
      wednesdayClassIds: ['y3'],
    })
    expect(screen.getByTestId('report')).toBeTruthy()
    const props = vi.mocked(FullAttendanceReport).mock.calls[0][0]
    expect(props.report).toMatchObject({ from: '2026-09-01', to: '2026-12-02' })
    expect(screen.getByRole('button', { name: 'Download PDF' })).toBeTruthy()
    expect(
      screen.getByRole('link', { name: '← Reports' }).getAttribute('href'),
    ).toBe('/reports?mode=range&from=2026-09-01&to=2026-12-02')
  })

  it('explains, without querying, when the range is not usable', async () => {
    render(
      await FullAttendanceReportPage(
        params({ from: '2027-01-01', to: '2027-02-01' }),
      ),
    )
    expect(screen.getByText(/Choose a date range/)).toBeTruthy()
    expect(getReportClasses).not.toHaveBeenCalled()
  })
})

describe('generateMetadata', () => {
  it('titles the page with the range, for the PDF file name', async () => {
    const metadata = await generateMetadata(
      params({ from: '2026-09-01', to: '2027-08-31' }),
    )
    expect(metadata.title).toEqual({
      absolute: 'HSHB Attendance Report 1 Sept 2026 – 2 Dec 2026',
    })
  })
})
