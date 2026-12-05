import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('@/auth', () => ({ auth: vi.fn() }))

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  redirect: vi.fn().mockImplementation((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`)
  }),
}))

vi.mock('@/db', () => ({
  getAllClasses: vi.fn(),
  getStaffWorkingBetween: vi.fn(),
  getStaffAttendanceByDate: vi.fn(),
  getStaffAttendanceForToday: vi.fn(),
}))

vi.mock('./StaffAttendanceTable', () => ({
  default: vi.fn(() => <div data-testid="staff-table" />),
}))

vi.mock('@/components/DatePicker', () => ({
  default: vi.fn(() => <div data-testid="date-picker" />),
}))

vi.mock('./PrintButton', () => ({
  default: vi.fn(() => <button>Print List</button>),
}))

import { auth } from '@/auth'
import {
  getAllClasses,
  getStaffWorkingBetween,
  getStaffAttendanceByDate,
  getStaffAttendanceForToday,
} from '@/db'
import { todayInSchoolTz } from '@/lib/datetime'

import StaffAttendancePage from './page'
import StaffAttendanceTable from './StaffAttendanceTable'

beforeEach(() => {
  vi.clearAllMocks()
})

const teacherSession = {
  user: { staffId: 'staff-1', role: 'teacher', name: 'Jane Smith' },
}

const adminSession = {
  user: { staffId: 'admin-1', role: 'admin', name: 'Bob Admin' },
}

const mockStaff = [
  {
    id: 'staff-1',
    first_name: 'Jane',
    last_name: 'Smith',
    display_name: null,
    role: 'teacher',
    email: 'jane@school.com',
    contact_number: null,
    created_at: null,
  },
]

const mockRecord = {
  id: 'sa-1',
  staff_id: 'staff-1',
  date: '2026-03-18',
  signed_in_at: '2026-03-18T09:00:00Z',
  signed_out_at: null,
  created_at: null,
  updated_at: null,
}

function makeSearchParams(params: Record<string, string> = {}) {
  return Promise.resolve(params) as Promise<{ date?: string }>
}

describe('StaffAttendancePage', () => {
  it('redirects to login when not authenticated', async () => {
    vi.mocked(auth).mockResolvedValue(null as any)

    await expect(
      StaffAttendancePage({ searchParams: makeSearchParams() }),
    ).rejects.toThrow('NEXT_REDIRECT:/login')
  })

  describe('teacher view', () => {
    beforeEach(() => {
      vi.mocked(auth).mockResolvedValue(teacherSession as any)
      vi.mocked(getAllClasses).mockResolvedValue([])
    })

    it('renders "Your Attendance Today" heading', async () => {
      vi.mocked(getStaffAttendanceForToday).mockResolvedValue(null)

      render(await StaffAttendancePage({ searchParams: makeSearchParams() }))

      expect(screen.getByText('Your Attendance Today')).toBeTruthy()
    })

    it('calls getStaffAttendanceForToday (not getStaffAttendanceByDate)', async () => {
      vi.mocked(getStaffAttendanceForToday).mockResolvedValue(mockRecord)

      render(await StaffAttendancePage({ searchParams: makeSearchParams() }))

      expect(getStaffAttendanceForToday).toHaveBeenCalledWith(
        'staff-1',
        expect.any(String),
      )
      expect(getStaffAttendanceByDate).not.toHaveBeenCalled()
    })

    it('renders the staff table with the teacher record', async () => {
      vi.mocked(getStaffAttendanceForToday).mockResolvedValue(mockRecord)

      render(await StaffAttendancePage({ searchParams: makeSearchParams() }))

      expect(screen.getByTestId('staff-table')).toBeTruthy()
    })

    it('throws if getStaffAttendanceForToday rejects', async () => {
      vi.mocked(getStaffAttendanceForToday).mockRejectedValue(
        new Error('DB error'),
      )

      await expect(
        StaffAttendancePage({ searchParams: makeSearchParams() }),
      ).rejects.toThrow('DB error')
    })
  })

  describe('secretary view', () => {
    const secretarySession = {
      user: { staffId: 'sec-1', role: 'secretary', name: 'Sue Secretary' },
    }

    beforeEach(() => {
      vi.mocked(auth).mockResolvedValue(secretarySession as any)
      vi.mocked(getStaffWorkingBetween).mockResolvedValue(mockStaff as any)
      vi.mocked(getStaffAttendanceByDate).mockResolvedValue([mockRecord])
      vi.mocked(getAllClasses).mockResolvedValue([])
    })

    it('renders Staff Sign-In heading (not teacher view)', async () => {
      render(await StaffAttendancePage({ searchParams: makeSearchParams() }))

      expect(screen.getByText('Staff Sign-In')).toBeTruthy()
    })

    it('calls getStaffAttendanceByDate (full staff list, not teacher-only)', async () => {
      render(await StaffAttendancePage({ searchParams: makeSearchParams() }))

      const today = todayInSchoolTz()
      expect(getStaffAttendanceByDate).toHaveBeenCalledWith(today)
      expect(getStaffAttendanceForToday).not.toHaveBeenCalled()
    })

    it('renders the date picker for secretary', async () => {
      render(await StaffAttendancePage({ searchParams: makeSearchParams() }))

      expect(screen.getByTestId('date-picker')).toBeTruthy()
    })
  })

  describe('admin view', () => {
    beforeEach(() => {
      vi.mocked(auth).mockResolvedValue(adminSession as any)
      vi.mocked(getStaffWorkingBetween).mockResolvedValue(mockStaff as any)
      vi.mocked(getStaffAttendanceByDate).mockResolvedValue([mockRecord])
      vi.mocked(getAllClasses).mockResolvedValue([])
    })

    it('renders Staff Sign-In heading', async () => {
      render(await StaffAttendancePage({ searchParams: makeSearchParams() }))

      expect(screen.getByText('Staff Sign-In')).toBeTruthy()
    })

    it('calls getStaffAttendanceByDate with today by default', async () => {
      render(await StaffAttendancePage({ searchParams: makeSearchParams() }))

      const today = todayInSchoolTz()
      expect(getStaffAttendanceByDate).toHaveBeenCalledWith(today)
      expect(getStaffAttendanceForToday).not.toHaveBeenCalled()
    })

    it('uses the date query param when provided', async () => {
      render(
        await StaffAttendancePage({
          searchParams: makeSearchParams({ date: '2026-01-15' }),
        }),
      )

      expect(getStaffAttendanceByDate).toHaveBeenCalledWith('2026-01-15')
      // The sheet lists only staff working that day.
      expect(getStaffWorkingBetween).toHaveBeenCalledWith(
        '2026-01-15',
        '2026-01-15',
      )
    })

    it('defaults a weekend day to 09:30', async () => {
      render(
        await StaffAttendancePage({
          searchParams: makeSearchParams({ date: '2026-03-14' }),
        }),
      )

      expect(vi.mocked(StaffAttendanceTable).mock.calls[0][0]).toMatchObject({
        date: '2026-03-14',
        today: todayInSchoolTz(),
        defaultTime: '09:30',
      })
    })

    it('defaults a weekday to 18:00', async () => {
      render(
        await StaffAttendancePage({
          searchParams: makeSearchParams({ date: '2026-01-15' }),
        }),
      )

      expect(vi.mocked(StaffAttendanceTable).mock.calls[0][0]).toMatchObject({
        date: '2026-01-15',
        defaultTime: '18:00',
      })
    })

    it('passes today and the current time when showing today', async () => {
      render(await StaffAttendancePage({ searchParams: makeSearchParams() }))

      const today = todayInSchoolTz()
      expect(vi.mocked(StaffAttendanceTable).mock.calls[0][0]).toMatchObject({
        date: today,
        today,
        defaultTime: expect.stringMatching(/^\d{2}:\d{2}$/),
      })
    })

    it('renders the date picker for admin', async () => {
      render(await StaffAttendancePage({ searchParams: makeSearchParams() }))

      expect(screen.getByTestId('date-picker')).toBeTruthy()
    })

    it('renders print button for admin', async () => {
      render(await StaffAttendancePage({ searchParams: makeSearchParams() }))

      expect(screen.getByText('Print List')).toBeTruthy()
    })

    it('asks the table for the print sheet', async () => {
      render(await StaffAttendancePage({ searchParams: makeSearchParams() }))

      expect(vi.mocked(StaffAttendanceTable).mock.calls[0][0]).toMatchObject({
        withPrintSheet: true,
      })
    })

    it('throws if getStaffWorkingBetween rejects', async () => {
      vi.mocked(getStaffWorkingBetween).mockRejectedValue(
        new Error('Network error'),
      )

      await expect(
        StaffAttendancePage({ searchParams: makeSearchParams() }),
      ).rejects.toThrow('Network error')
    })

    it('throws if getStaffAttendanceByDate rejects', async () => {
      vi.mocked(getStaffAttendanceByDate).mockRejectedValue(
        new Error('DB unavailable'),
      )

      await expect(
        StaffAttendancePage({ searchParams: makeSearchParams() }),
      ).rejects.toThrow('DB unavailable')
    })
  })

  describe('class order', () => {
    const staff = ['alevel', 'none', 'alpha', 'gcse'].map((id) => ({
      ...mockStaff[0],
      id,
      last_name: id,
    }))
    const classes = [
      {
        id: 'c1',
        name: 'A Level',
        year_group: 'A Level',
        teacher_id: 'alevel',
      },
      { id: 'c2', name: 'Alpha', year_group: '1', teacher_id: 'alpha' },
      { id: 'c3', name: 'GCSE I', year_group: 'GCSE', teacher_id: 'gcse' },
    ].map((cls) => ({ ...cls, room_number: null }))

    it('sorts a non-stage class by its year group, with no class last', async () => {
      vi.mocked(auth).mockResolvedValue(adminSession as any)
      vi.mocked(getStaffWorkingBetween).mockResolvedValue(staff as any)
      vi.mocked(getStaffAttendanceByDate).mockResolvedValue([])
      vi.mocked(getAllClasses).mockResolvedValue(classes as any)

      render(await StaffAttendancePage({ searchParams: makeSearchParams() }))

      const { rows } = vi.mocked(StaffAttendanceTable).mock.calls[0][0]
      expect(rows.map((r) => r.staff.id)).toEqual([
        'alpha',
        'gcse',
        'alevel',
        'none',
      ])
      expect(rows[0].staff.class_year_group).toBe('1')
    })
  })
})
