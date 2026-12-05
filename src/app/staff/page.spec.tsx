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
  getAllStaffWithClasses: vi.fn(),
}))

const emailGroups = vi.hoisted(() => ({
  current: [] as { label: string; emails: string[] }[],
}))
vi.mock('@/clientComponents/EmailDropdown', () => ({
  default: ({ groups }: { groups: { label: string; emails: string[] }[] }) => {
    emailGroups.current = groups
    return null
  },
}))

import { auth } from '@/auth'
import { getAllStaffWithClasses } from '@/db'

import StaffPage from './page'

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(auth).mockResolvedValue({
    user: { role: 'teacher', staffId: 'staff-1' },
  } as any)
})

const mockStaff = [
  {
    id: 'staff-1',
    title: 'Mrs',
    first_name: 'Jane',
    last_name: 'Smith',
    display_name: 'Jane Smith',
    role: 'teacher',
    email: 'jane@school.com',
    contact_number: '07700 900001',
    personal_email: 'jane@gmail.com',
    left_on: null,
    classes: [
      { id: 'class-1', name: 'Year 3A', room_number: 'R12', year_group: '3' },
    ],
  },
  {
    id: 'staff-2',
    title: 'Mr',
    first_name: 'Bob',
    last_name: 'Jones',
    display_name: null,
    role: 'admin',
    email: 'bob@school.com',
    contact_number: null,
    personal_email: null,
    left_on: null,
    classes: [],
  },
]

describe('StaffPage', () => {
  it('redirects to login when not authenticated', async () => {
    vi.mocked(auth).mockResolvedValue(null as any)

    await expect(
      StaffPage({ searchParams: Promise.resolve({}) }),
    ).rejects.toThrow('NEXT_REDIRECT:/login')
  })

  it('renders the Staff heading', async () => {
    vi.mocked(getAllStaffWithClasses).mockResolvedValue(mockStaff as any)

    render(await StaffPage({ searchParams: Promise.resolve({}) }))
    expect(screen.getByText('Staff')).toBeTruthy()
  })

  it('shows empty state when no staff exist', async () => {
    vi.mocked(getAllStaffWithClasses).mockResolvedValue([])

    render(await StaffPage({ searchParams: Promise.resolve({}) }))
    expect(screen.getByText('No staff found.')).toBeTruthy()
  })

  it('renders staff first/last names, display name, roles, and emails', async () => {
    vi.mocked(getAllStaffWithClasses).mockResolvedValue(mockStaff as any)

    render(await StaffPage({ searchParams: Promise.resolve({}) }))
    // Full name shown in primary td; 'Jane Smith' also matches display_name column
    expect(screen.getAllByText('Jane Smith').length).toBeGreaterThan(0)
    // Bob has no display_name; last name appears directly in the desktop-only column
    expect(screen.getAllByText('Jones').length).toBeGreaterThan(0)
    expect(screen.getByText('Teacher')).toBeTruthy()
    expect(screen.getByText('Admin')).toBeTruthy()
    // Email is visible to all roles
    expect(screen.getByText('Email')).toBeTruthy()
    expect(screen.getAllByText('jane@school.com').length).toBeGreaterThan(0)
    expect(screen.getAllByText('bob@school.com').length).toBeGreaterThan(0)
  })

  it('shows the Title column with each staff title', async () => {
    vi.mocked(getAllStaffWithClasses).mockResolvedValue(mockStaff as any)

    render(await StaffPage({ searchParams: Promise.resolve({}) }))
    expect(screen.getByText('Title')).toBeTruthy()
    expect(screen.getAllByText('Mrs').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Mr').length).toBeGreaterThan(0)
  })

  it('shows class name and room number for teachers', async () => {
    vi.mocked(getAllStaffWithClasses).mockResolvedValue(mockStaff as any)

    render(await StaffPage({ searchParams: Promise.resolve({}) }))
    expect(screen.getByText('Year 3A')).toBeTruthy()
    expect(screen.getByText('R12')).toBeTruthy()
  })

  it('shows dash for staff with no class assigned', async () => {
    vi.mocked(getAllStaffWithClasses).mockResolvedValue(mockStaff as any)

    render(await StaffPage({ searchParams: Promise.resolve({}) }))
    // Bob Jones has no classes — expect em-dash placeholders in class/room columns
    const dashes = screen.getAllByText('—')
    expect(dashes.length).toBeGreaterThan(0)
  })

  it('hides contact and personal email columns for teachers', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: 'teacher', staffId: 'staff-1' },
    } as any)
    vi.mocked(getAllStaffWithClasses).mockResolvedValue(mockStaff as any)

    render(await StaffPage({ searchParams: Promise.resolve({}) }))
    expect(screen.queryByText('Contact')).toBeNull()
    expect(screen.queryByText('07700 900001')).toBeNull()
    expect(screen.queryByText('Personal Email')).toBeNull()
    expect(screen.queryByText('jane@gmail.com')).toBeNull()
  })

  it('shows contact and personal email columns for admin', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: 'admin', staffId: 'staff-1' },
    } as any)
    vi.mocked(getAllStaffWithClasses).mockResolvedValue(mockStaff as any)

    render(await StaffPage({ searchParams: Promise.resolve({}) }))
    expect(screen.getByText('Contact')).toBeTruthy()
    expect(screen.getByText('Personal Email')).toBeTruthy()
    // Contact number appears in both mobile card and desktop column
    expect(screen.getAllByText('07700 900001').length).toBeGreaterThan(0)
    // Personal email appears in both mobile card and desktop column
    expect(screen.getAllByText('jane@gmail.com').length).toBeGreaterThan(0)
  })

  it('shows contact column for headteacher', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: 'headteacher', staffId: 'staff-1' },
    } as any)
    vi.mocked(getAllStaffWithClasses).mockResolvedValue(mockStaff as any)

    render(await StaffPage({ searchParams: Promise.resolve({}) }))
    expect(screen.getByText('Contact')).toBeTruthy()
    // Contact number appears in both mobile card and desktop column
    expect(screen.getAllByText('07700 900001').length).toBeGreaterThan(0)
  })

  it('shows contact column for secretary', async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: 'secretary', staffId: 'staff-1' },
    } as any)
    vi.mocked(getAllStaffWithClasses).mockResolvedValue(mockStaff as any)

    render(await StaffPage({ searchParams: Promise.resolve({}) }))
    expect(screen.getByText('Contact')).toBeTruthy()
    // Contact number appears in both mobile card and desktop column
    expect(screen.getAllByText('07700 900001').length).toBeGreaterThan(0)
  })

  it('sorts a non-stage class by its year group, with no class last', async () => {
    const member = (id: string, last: string, cls: object | null) => ({
      ...mockStaff[1],
      id,
      last_name: last,
      classes: cls ? [{ id: `class-${id}`, room_number: null, ...cls }] : [],
    })
    vi.mocked(getAllStaffWithClasses).mockResolvedValue([
      member('s1', 'Zeta', { name: 'A Level', year_group: 'A Level' }),
      member('s2', 'Yarrow', null),
      member('s3', 'Xylo', { name: 'Alpha', year_group: '1' }),
      member('s4', 'Walsh', { name: 'GCSE I', year_group: 'GCSE' }),
    ] as any)

    render(await StaffPage({ searchParams: Promise.resolve({}) }))

    const text = document.body.textContent ?? ''
    const order = ['Xylo', 'Walsh', 'Zeta', 'Yarrow'].map((name) =>
      text.indexOf(name),
    )
    expect(order.every((at) => at >= 0)).toBe(true)
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })

  it('lists current staff only by default, with a link to show leavers', async () => {
    vi.mocked(getAllStaffWithClasses).mockResolvedValue(mockStaff as any)

    render(await StaffPage({ searchParams: Promise.resolve({}) }))

    expect(getAllStaffWithClasses).toHaveBeenCalledWith(
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      false,
    )
    expect(screen.getByRole('link', { name: 'Show leavers' })).toHaveAttribute(
      'href',
      '/staff?leavers=1',
    )
  })

  it('includes leavers with ?leavers=1, with a link to hide them', async () => {
    vi.mocked(getAllStaffWithClasses).mockResolvedValue(mockStaff as any)

    render(await StaffPage({ searchParams: Promise.resolve({ leavers: '1' }) }))

    expect(getAllStaffWithClasses).toHaveBeenCalledWith(
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      true,
    )
    expect(screen.getByRole('link', { name: 'Hide leavers' })).toHaveAttribute(
      'href',
      '/staff',
    )
  })

  it('leaves leavers out of the email lists', async () => {
    vi.mocked(getAllStaffWithClasses).mockResolvedValue([
      mockStaff[0],
      {
        ...mockStaff[1],
        id: 'staff-left',
        role: 'teacher',
        email: 'gone@school.com',
        left_on: '2020-11-01',
      },
    ] as any)

    render(await StaffPage({ searchParams: Promise.resolve({ leavers: '1' }) }))

    const allEmails = emailGroups.current.flatMap((g) => g.emails)
    expect(allEmails).not.toContain('gone@school.com')
    expect(allEmails).toContain('jane@school.com')
  })

  it('keeps someone serving notice in the email lists', async () => {
    vi.mocked(getAllStaffWithClasses).mockResolvedValue([
      {
        ...mockStaff[1],
        id: 'staff-leaving',
        role: 'teacher',
        email: 'leaving@school.com',
        left_on: '2999-07-20',
      },
    ] as any)

    render(await StaffPage({ searchParams: Promise.resolve({}) }))

    const allEmails = emailGroups.current.flatMap((g) => g.emails)
    expect(allEmails).toContain('leaving@school.com')
  })
})
