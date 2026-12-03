import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'

vi.mock('@/auth', () => ({
  auth: vi.fn(),
}))

vi.mock('@/db', () => ({
  getClassSessionDates: vi.fn(),
  getClassWithStudents: vi.fn(),
}))

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`)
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

vi.mock('@/components/EmailClassDropdown', () => ({
  default: () => <div>EmailClassDropdown</div>,
}))

vi.mock('../PrintButton', () => ({
  default: () => <button>Print</button>,
}))

import { auth } from '@/auth'
import { getClassSessionDates, getClassWithStudents } from '@/db'
import { todayInSchoolTz } from '@/lib/datetime'

import ClassRegisterPage from './page'

type MockStudent = {
  id: string
  student_code: string | null
  first_name: string
  last_name: string
  allergies: string | null
  primary_guardian: {
    first_name: string
    last_name: string
    phone: string | null
    email: string | null
  } | null
  secondary_guardian: null
}

function makeStudent(overrides: Partial<MockStudent> = {}): MockStudent {
  return {
    id: 'student-1',
    student_code: 'S001',
    first_name: 'Nikos',
    last_name: 'Papadopoulos',
    allergies: null,
    primary_guardian: {
      first_name: 'Maria',
      last_name: 'Papadopoulos',
      phone: '07700 900000',
      email: 'maria@example.com',
    },
    secondary_guardian: null,
    ...overrides,
  }
}

type MockHistoryRow = {
  start_date: string
  end_date: string | null
  student: { id: string; first_name: string; last_name: string } | null
}

function makeClass(
  students: MockStudent[] = [makeStudent()],
  enrolmentHistory: MockHistoryRow[] = [],
): unknown {
  return {
    id: 'class-1',
    name: 'Alpha',
    year_group: '1',
    academic_year: '2025-26',
    academic_year_id: 'year-1',
    academic_year_start: '2025-09-01',
    teacher_id: 'staff-1',
    teacher: {
      first_name: 'Tom',
      last_name: 'Teacher',
      display_name: null,
      email: 'tom.teacher@hshb.org.uk',
    },
    student_classes: students.map((student) => ({ student })),
    enrolment_history: enrolmentHistory,
  }
}

function mockSession(role: string, staffId = 'staff-1'): void {
  vi.mocked(auth).mockResolvedValue({
    user: { role, staffId },
  } as unknown as Awaited<ReturnType<typeof auth>>)
}

function mockClass(cls: unknown): void {
  vi.mocked(getClassWithStudents).mockResolvedValue(
    cls as Awaited<ReturnType<typeof getClassWithStudents>>,
  )
}

async function renderPage(): Promise<void> {
  render(
    await ClassRegisterPage({ params: Promise.resolve({ id: 'class-1' }) }),
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getClassSessionDates).mockResolvedValue([])
})

describe('ClassRegisterPage', () => {
  it('redirects to /login when there is no session', async () => {
    vi.mocked(auth).mockResolvedValue(
      null as unknown as Awaited<ReturnType<typeof auth>>,
    )
    await expect(renderPage()).rejects.toThrow('REDIRECT:/login')
  })

  it('shows not found when the class does not exist', async () => {
    mockSession('admin')
    mockClass(null)
    await expect(renderPage()).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404')
  })

  it("shows not found for another teacher's class", async () => {
    mockSession('teacher', 'staff-2')
    mockClass(makeClass())
    await expect(renderPage()).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404')
  })

  it("links the class's teacher to the class's attendance report", async () => {
    mockSession('teacher', 'staff-1')
    mockClass(makeClass())
    await renderPage()

    expect(
      screen.getByRole('link', { name: 'Attendance report' }),
    ).toHaveAttribute('href', '/classes/class-1/attendance-report')
  })

  it('orders the header actions: report, print, then email', async () => {
    mockSession('admin')
    mockClass(makeClass())
    await renderPage()

    const report = screen.getByRole('link', { name: 'Attendance report' })
    const actions = report.parentElement!
    expect([...actions.children].map((el) => el.textContent)).toEqual([
      'Attendance report',
      'Print',
      'EmailClassDropdown',
    ])
  })

  it("shows the teacher's work email as a mailto link, not a phone number", async () => {
    mockSession('admin')
    mockClass(makeClass())
    await renderPage()

    const link = screen.getByRole('link', { name: 'tom.teacher@hshb.org.uk' })
    expect(link).toHaveAttribute('href', 'mailto:tom.teacher@hshb.org.uk')
    expect(document.querySelectorAll('a[href^="tel:"]')).toHaveLength(1)
  })

  it('shows a Student ID column with each student code', async () => {
    mockSession('admin')
    mockClass(makeClass())
    await renderPage()

    expect(
      screen.getByRole('columnheader', { name: 'Student ID' }),
    ).toBeInTheDocument()
    const row = screen.getByRole('row', { name: /Nikos/ })
    expect(within(row).getByText('S001')).toBeInTheDocument()
  })

  it('shows a dash when a student has no code', async () => {
    mockSession('admin')
    mockClass(makeClass([makeStudent({ student_code: null })]))
    await renderPage()

    const row = screen.getByRole('row', { name: /Nikos/ })
    expect(within(row).getAllByRole('cell')[1]).toHaveTextContent('—')
  })

  it('labels the guardian column "Primary Contact"', async () => {
    mockSession('admin')
    mockClass(makeClass())
    await renderPage()

    expect(
      screen.getByRole('columnheader', { name: 'Primary Contact' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('columnheader', { name: 'Guardian' }),
    ).not.toBeInTheDocument()
  })

  it('renders the enrolment history table below the register', async () => {
    mockSession('admin')
    mockClass(
      makeClass(
        [makeStudent()],
        [
          {
            start_date: '2026-09-01',
            end_date: null,
            student: { id: 's-2', first_name: 'Bob', last_name: 'Brown' },
          },
        ],
      ),
    )
    await renderPage()

    expect(screen.getByText('Enrolment history')).toBeTruthy()
    expect(screen.getByText('Brown, Bob')).toBeTruthy()
  })

  it('renders nothing for enrolment history when there is none', async () => {
    mockSession('admin')
    mockClass(makeClass([makeStudent()], []))
    await renderPage()

    expect(screen.queryByText('Enrolment history')).toBeNull()
  })

  it('shows "No current students. See enrolment history below." when a completed class has history', async () => {
    mockSession('admin')
    mockClass(
      makeClass(
        [],
        [
          {
            start_date: '2025-09-01',
            end_date: '2026-09-01',
            student: { id: 's-2', first_name: 'Bob', last_name: 'Brown' },
          },
        ],
      ),
    )
    await renderPage()

    expect(
      screen.getByText('No current students. See enrolment history below.'),
    ).toBeTruthy()
  })

  it('shows the plain empty message when there is no history either', async () => {
    mockSession('admin')
    mockClass(makeClass([], []))
    await renderPage()

    expect(screen.getByText('No students enrolled in this class.')).toBeTruthy()
  })

  it('renders class session dates for this class and today', async () => {
    mockSession('admin')
    mockClass(makeClass())
    vi.mocked(getClassSessionDates).mockResolvedValue([
      {
        date: '2026-10-17',
        taken: true,
        roster: 12,
        attended: 11,
        absent: 1,
      },
    ])

    await renderPage()

    expect(getClassSessionDates).toHaveBeenCalledWith(
      'class-1',
      'year-1',
      '2025-09-01',
      todayInSchoolTz(),
    )
    // The async child sits inside Suspense, which this render does not flush.
  })
})
