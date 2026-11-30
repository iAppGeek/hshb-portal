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

vi.mock('./StaffLeaverSection', () => ({
  default: ({
    staffId,
    startedOn,
    today,
  }: {
    staffId: string
    startedOn: string
    today: string
  }) => (
    <div
      data-testid="leaver-section"
      data-staff-id={staffId}
      data-started-on={startedOn}
      data-today={today}
    />
  ),
}))

import { auth } from '@/auth'
import { getStaffById } from '@/db'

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

  it('offers to mark a current staff member as a leaver', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: 'admin', staffId: 'staff-9' },
    } as any)

    render(await EditStaffPage({ params }))

    const section = screen.getByTestId('leaver-section')
    expect(section.dataset.staffId).toBe('staff-1')
    expect(section.dataset.today).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(section.dataset.startedOn).toBe('2024-09-01')
    expect(screen.queryByText(/Last working day/)).not.toBeInTheDocument()
  })

  it('shows when a leaver left, with a link to their HR record for admins', async () => {
    vi.mocked(getStaffById).mockResolvedValue({
      ...mockStaff,
      left_on: '2026-11-20',
    } as any)
    vi.mocked(auth).mockResolvedValue({
      user: { role: 'admin', staffId: 'staff-9' },
    } as any)

    render(await EditStaffPage({ params }))

    expect(screen.getByText('Last working day 20/11/2026')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'HR record' })).toHaveAttribute(
      'href',
      '/hr/staff/staff-1',
    )
    expect(screen.queryByTestId('leaver-section')).not.toBeInTheDocument()
  })

  it('does not let an admin mark themselves as a leaver', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: 'admin', staffId: 'staff-1' },
    } as any)

    render(await EditStaffPage({ params }))

    expect(screen.queryByTestId('leaver-section')).not.toBeInTheDocument()
    expect(
      screen.getByText('To mark yourself as a leaver, ask another admin.'),
    ).toBeInTheDocument()
  })
})
