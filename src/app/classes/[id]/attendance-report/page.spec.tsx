import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('@/auth', () => ({ auth: vi.fn() }))

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  redirect: vi.fn().mockImplementation((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`)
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

vi.mock('next/form', () => ({
  default: ({
    children,
    action,
    className,
  }: {
    children: React.ReactNode
    action: string
    className?: string
  }) => (
    <form action={action} className={className}>
      {children}
    </form>
  ),
}))

vi.mock('@/db', () => ({
  getAttendanceReportClass: vi.fn(),
  getClassAttendanceReport: vi.fn(),
  getReportClasses: vi.fn(),
}))

vi.mock('@/components/attendance-report/FullAttendanceReport', () => ({
  ClassAttendanceReport: vi.fn(() => <div data-testid="report" />),
}))

import { auth } from '@/auth'
import { ClassAttendanceReport } from '@/components/attendance-report/FullAttendanceReport'
import {
  getAttendanceReportClass,
  getClassAttendanceReport,
  getReportClasses,
} from '@/db'
import type {
  ClassAttendanceData,
  ReportClassSource,
} from '@/lib/fullAttendanceReport'

import ClassAttendanceReportPage, { generateMetadata } from './page'

const ALPHA = '10000000-0000-0000-0000-000000000001'

const alpha = {
  id: ALPHA,
  name: 'Year 3',
  teacherId: 'teacher-1',
  yearStart: '2026-09-01',
  yearEnd: '2027-07-31',
}

const source = (
  id: string,
  name: string,
  yearGroup: string,
): ReportClassSource => ({
  id,
  name,
  yearGroup,
  roomNumber: null,
  active: true,
  teacher: null,
  academicYearCode: '2026-27',
})

const sources = [
  source(ALPHA, 'Year 3', '3'),
  source('reception', 'Reception', 'Reception'),
  source('test', 'Example Class', 'Test'),
]

const counts = {
  possible: 2,
  attended: 2,
  wedPossible: 1,
  wedAttended: 1,
  satPossible: 1,
  satAttended: 1,
}

const data: ClassAttendanceData = {
  reportedClassIds: [ALPHA, 'reception'],
  classes: [
    {
      ...counts,
      classId: ALPHA,
      fromDate: '2026-09-02',
      currentStudents: 1,
      leavers: 0,
      late: 0,
      absent: 0,
      unmarked: 0,
      wedExpected: 1,
      wedTaken: 1,
      satExpected: 1,
      satTaken: 1,
    },
  ],
  classDays: [],
  students: [
    {
      ...counts,
      classId: ALPHA,
      studentId: 's1',
      firstName: 'Nikos',
      lastName: 'Papadopoulos',
      current: true,
      classes: ['Year 3'],
      late: 0,
      absent: 0,
      unmarked: 0,
    },
  ],
}

function session(role: string, staffId = 'teacher-1') {
  vi.mocked(auth).mockResolvedValue({ user: { role, staffId } } as never)
}

const props = (search: Record<string, string> = {}, id = ALPHA) => ({
  params: Promise.resolve({ id }),
  searchParams: Promise.resolve(search),
})

async function renderPage(search: Record<string, string> = {}) {
  render(await ClassAttendanceReportPage(props(search)))
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-02T12:00:00Z'))
  session('teacher')
  vi.mocked(getAttendanceReportClass).mockResolvedValue(alpha)
  vi.mocked(getReportClasses).mockResolvedValue(sources)
  vi.mocked(getClassAttendanceReport).mockResolvedValue(data)
})

describe('ClassAttendanceReportPage', () => {
  it('needs a signed-in member of staff', async () => {
    vi.mocked(auth).mockResolvedValue(null as never)
    await expect(renderPage()).rejects.toThrow('NEXT_REDIRECT:/login')
  })

  it('is not found when the class does not exist', async () => {
    vi.mocked(getAttendanceReportClass).mockResolvedValue(null)
    await expect(renderPage()).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404')
  })

  it("is not found for another teacher's class, without reading it", async () => {
    session('teacher', 'teacher-2')
    await expect(renderPage()).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404')
    expect(getClassAttendanceReport).not.toHaveBeenCalled()
  })

  it.each(['admin', 'headteacher', 'secretary'])(
    'lets the %s see any class',
    async (role) => {
      session(role, 'someone-else')
      await renderPage()
      expect(screen.getByTestId('report')).toBeTruthy()
    },
  )

  it("reads the class's page over the whole report's classes, this year so far", async () => {
    await renderPage()
    expect(getReportClasses).toHaveBeenCalledWith('2026-09-01', '2026-12-02')
    // The same scope as the full report, so school days and missing
    // registers are counted the same way.
    expect(getClassAttendanceReport).toHaveBeenCalledWith(
      {
        from: '2026-09-01',
        to: '2026-12-02',
        classIds: [ALPHA, 'reception'],
        wednesdayClassIds: [ALPHA],
      },
      ALPHA,
    )
    const { report } = vi.mocked(ClassAttendanceReport).mock.calls[0][0]
    expect(report).toMatchObject({
      from: '2026-09-01',
      to: '2026-12-02',
      yearCodes: ['2026-27'],
      cls: {
        id: ALPHA,
        name: 'Year 3',
        hasWednesday: true,
        currentStudents: 1,
      },
    })
    expect(screen.getByRole('button', { name: 'Download PDF' })).toBeTruthy()
    expect(
      screen.getByRole('link', { name: '← Register' }).getAttribute('href'),
    ).toBe(`/classes/${ALPHA}`)
  })

  it('reports on the dates asked for, ending today at the latest', async () => {
    await renderPage({ from: '2026-10-01', to: '2027-01-31' })
    expect(getReportClasses).toHaveBeenCalledWith('2026-10-01', '2026-12-02')
    expect(screen.getByLabelText('From')).toHaveValue('2026-10-01')
    expect(screen.getByLabelText('To')).toHaveValue('2026-12-02')
    expect(
      screen.getByRole('button', { name: 'Load' }).closest('form'),
    ).toHaveAttribute('action', `/classes/${ALPHA}/attendance-report`)
  })

  it('reports on the whole of a past academic year', async () => {
    vi.mocked(getAttendanceReportClass).mockResolvedValue({
      ...alpha,
      yearStart: '2025-09-01',
      yearEnd: '2026-07-31',
    })
    await renderPage()
    expect(getReportClasses).toHaveBeenCalledWith('2025-09-01', '2026-07-31')
  })

  it('does not read a test class, which is not in the report', async () => {
    vi.mocked(getAttendanceReportClass).mockResolvedValue({
      ...alpha,
      id: 'test',
      name: 'Example Class',
    })
    await renderPage()
    expect(getClassAttendanceReport).not.toHaveBeenCalled()
    expect(
      screen.getByText(
        'Example Class has no registers or students between 1 Sept 2026 – 2 Dec 2026.',
      ),
    ).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Download PDF' })).toBeNull()
  })

  it('says so when the class has nothing in the dates', async () => {
    vi.mocked(getClassAttendanceReport).mockResolvedValue({
      ...data,
      classes: [],
      students: [],
    })
    await renderPage()
    expect(screen.queryByTestId('report')).toBeNull()
    expect(screen.getByText(/has no registers or students/)).toBeTruthy()
  })

  it('explains, without reading, when the dates have not started', async () => {
    await renderPage({ from: '2027-01-01', to: '2027-02-01' })
    expect(
      screen.getByText(/Choose dates that have already started/),
    ).toBeTruthy()
    expect(getReportClasses).not.toHaveBeenCalled()
    expect(screen.getByLabelText('From')).toHaveValue('2027-01-01')
  })
})

describe('generateMetadata', () => {
  it('titles the page with the class and dates, for the PDF file name', async () => {
    const metadata = await generateMetadata(props())
    expect(metadata.title).toEqual({
      absolute: 'HSHB Attendance Report Year 3 1 Sept 2026 – 2 Dec 2026',
    })
  })

  it("does not name another teacher's class", async () => {
    session('teacher', 'teacher-2')
    const metadata = await generateMetadata(props())
    expect(metadata.title).toBe('Attendance report')
  })
})
