import { describe, it, expect, vi, beforeEach } from 'vitest'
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
  getStaffById: vi.fn(),
  getStaffEmployments: vi.fn(),
}))

vi.mock('../../StaffForm', () => ({
  default: ({
    initial,
  }: {
    initial: { first_name: string; last_name: string }
  }) => (
    <div>
      StaffForm:{initial.last_name},{initial.first_name}
    </div>
  ),
}))

vi.mock('../../actions', () => ({ saveStaffAction: vi.fn() }))

vi.mock('./EmploymentSection', () => ({
  default: ({
    staffId,
    periods,
    today,
    isSelf,
  }: {
    staffId: string
    periods: { id: string }[]
    today: string
    isSelf: boolean
  }) => (
    <div
      data-testid="employment-section"
      data-staff-id={staffId}
      data-periods={periods.map((p) => p.id).join(',')}
      data-today={today}
      data-is-self={String(isSelf)}
    />
  ),
}))

import { auth } from '@/auth'
import { getStaffById, getStaffEmployments } from '@/db'

import EditStaffPage from './page'

const mockStaff = {
  id: 'staff-1',
  title: 'Ms',
  first_name: 'Alice',
  last_name: 'Smith',
  email: 'alice@school.com',
  role: 'teacher',
  display_name: null,
  contact_number: null,
  personal_email: null,
  left_on: null,
  started_on: '2024-09-01',
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getStaffById).mockResolvedValue(mockStaff as any)
  vi.mocked(getStaffEmployments).mockResolvedValue([
    { id: 'emp-1', started_on: '2024-09-01', left_on: null },
  ])
})

const params = Promise.resolve({ id: 'staff-1' })

describe('EditStaffPage', () => {
  it('redirects to /staff for non-admin roles', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: 'teacher', staffId: 'staff-1' },
    } as any)

    await expect(EditStaffPage({ params })).rejects.toThrow(
      'NEXT_REDIRECT:/staff',
    )
  })

  it('redirects to /staff for secretary role', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: 'secretary', staffId: 'staff-1' },
    } as any)

    await expect(EditStaffPage({ params })).rejects.toThrow(
      'NEXT_REDIRECT:/staff',
    )
  })

  it('shows not found when staff not found', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: 'admin', staffId: 'staff-1' },
    } as any)
    vi.mocked(getStaffById).mockResolvedValue(null as any)

    await expect(EditStaffPage({ params })).rejects.toThrow(
      'NEXT_HTTP_ERROR_FALLBACK;404',
    )
  })

  it('renders heading with staff name for admin', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: 'admin', staffId: 'staff-1' },
    } as any)

    render(await EditStaffPage({ params }))
    expect(screen.getByText('Edit Staff: Smith, Alice')).toBeTruthy()
  })

  it('renders StaffForm for admin', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: 'admin', staffId: 'staff-1' },
    } as any)

    render(await EditStaffPage({ params }))
    expect(screen.getByText('StaffForm:Smith,Alice')).toBeTruthy()
  })

  it("shows another member's employment periods for editing", async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: 'admin', staffId: 'staff-9' },
    } as any)

    render(await EditStaffPage({ params }))

    const section = screen.getByTestId('employment-section')
    expect(section.dataset.staffId).toBe('staff-1')
    expect(section.dataset.periods).toBe('emp-1')
    expect(section.dataset.today).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(section.dataset.isSelf).toBe('false')
    expect(getStaffEmployments).toHaveBeenCalledWith('staff-1')
    expect(screen.queryByTestId('employment-notice')).not.toBeInTheDocument()
  })

  it('shows when a leaver left, with a link to their HR record for admins', async () => {
    vi.mocked(getStaffById).mockResolvedValue({
      ...mockStaff,
      left_on: '2020-11-20',
    } as any)
    vi.mocked(auth).mockResolvedValue({
      user: { role: 'admin', staffId: 'staff-9' },
    } as any)

    render(await EditStaffPage({ params }))

    expect(screen.getByTestId('employment-notice')).toHaveTextContent(
      'Left 20/11/2020',
    )
    expect(screen.getByRole('link', { name: 'HR record' })).toHaveAttribute(
      'href',
      '/hr/staff/staff-1',
    )
  })

  it('says someone serving notice is leaving, not left', async () => {
    vi.mocked(getStaffById).mockResolvedValue({
      ...mockStaff,
      left_on: '2999-07-20',
    } as any)
    vi.mocked(auth).mockResolvedValue({
      user: { role: 'admin', staffId: 'staff-9' },
    } as any)

    render(await EditStaffPage({ params }))

    const notice = screen.getByTestId('employment-notice')
    expect(notice).toHaveTextContent('Leaving 20/07/2999')
    expect(notice).not.toHaveTextContent(/^Left/)
  })

  it('says when someone who has not started yet starts', async () => {
    vi.mocked(getStaffById).mockResolvedValue({
      ...mockStaff,
      started_on: '2999-01-04',
    } as any)
    vi.mocked(auth).mockResolvedValue({
      user: { role: 'admin', staffId: 'staff-9' },
    } as any)

    render(await EditStaffPage({ params }))

    expect(screen.getByTestId('employment-notice')).toHaveTextContent(
      'Starts 04/01/2999',
    )
  })

  it("shows an admin's own employment read-only", async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: 'admin', staffId: 'staff-1' },
    } as any)

    render(await EditStaffPage({ params }))

    expect(screen.getByTestId('employment-section').dataset.isSelf).toBe('true')
  })
})
