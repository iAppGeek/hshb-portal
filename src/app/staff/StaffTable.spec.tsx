import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('next/link', () => ({
  default: ({
    children,
    href,
  }: {
    children: React.ReactNode
    href: string
  }) => <a href={href}>{children}</a>,
}))

import StaffTable, { type StaffMember } from './StaffTable'

beforeEach(() => {
  vi.clearAllMocks()
})

const mockStaff: StaffMember[] = [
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
    classes: [{ id: 'class-1', name: 'Year 3A', room_number: 'R12' }],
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
] as unknown as StaffMember[]

describe('StaffTable', () => {
  it('renders each member once in the stacked title and once in a desktop cell', () => {
    render(
      <StaffTable
        staff={mockStaff}
        canEdit={false}
        canSeeContact={false}
        role="admin"
        today="2026-11-30"
      />,
    )
    // Stacked title merges title + first + last name into one string, so
    // "Jane" alone only appears in it as a substring — assert the full
    // stacked title, then the desktop-only First/Last name cells separately.
    expect(screen.getByText('Mrs Jane Smith')).toBeTruthy()
    expect(screen.getByText('Mr Bob Jones')).toBeTruthy()
    expect(screen.getByText('Jane', { selector: 'td' })).toBeTruthy()
    expect(screen.getByText('Jones', { selector: 'td' })).toBeTruthy()
  })

  it('renders the role label in its own desktop cell', () => {
    render(
      <StaffTable
        staff={mockStaff}
        canEdit={false}
        canSeeContact={false}
        role="admin"
        today="2026-11-30"
      />,
    )
    expect(screen.getByText('Teacher')).toBeTruthy()
    expect(screen.getByText('Admin')).toBeTruthy()
  })

  it('shows dash for staff with no class assigned', () => {
    render(
      <StaffTable
        staff={mockStaff}
        canEdit={false}
        canSeeContact={false}
        role="admin"
        today="2026-11-30"
      />,
    )
    expect(screen.getAllByText('—').length).toBeGreaterThan(0)
    expect(screen.getByText('Year 3A')).toBeTruthy()
    expect(screen.getByText('R12')).toBeTruthy()
  })

  it('hides the Contact and Personal Email columns when canSeeContact is false', () => {
    render(
      <StaffTable
        staff={mockStaff}
        canEdit={false}
        canSeeContact={false}
        role="admin"
        today="2026-11-30"
      />,
    )
    expect(screen.queryByText('Contact')).toBeNull()
    expect(screen.queryByText('Personal Email')).toBeNull()
    expect(screen.queryByText('07700 900001')).toBeNull()
  })

  it('shows the Contact and Personal Email columns when canSeeContact is true', () => {
    render(
      <StaffTable
        staff={mockStaff}
        canEdit={false}
        canSeeContact={true}
        role="admin"
        today="2026-11-30"
      />,
    )
    expect(screen.getByText('Contact')).toBeTruthy()
    expect(screen.getByText('Personal Email')).toBeTruthy()
    expect(screen.getAllByRole('link', { name: '07700 900001' }).length).toBe(2) // desktop cell + stacked details line
  })

  it('shows Edit links when canEdit is true', () => {
    render(
      <StaffTable
        staff={mockStaff}
        canEdit={true}
        canSeeContact={false}
        role="admin"
        today="2026-11-30"
      />,
    )
    const editLinks = screen.getAllByRole('link', { name: 'Edit' })
    // Two members × (titleAside + desktop Actions cell)
    expect(editLinks).toHaveLength(4)
    expect(editLinks[0].getAttribute('href')).toBe('/staff/staff-1/edit')
  })

  it('shows a disabled Edit affordance when canEdit is false but the role sees all data', () => {
    render(
      <StaffTable
        staff={mockStaff}
        canEdit={false}
        canSeeContact={false}
        role="admin"
        today="2026-11-30"
      />,
    )
    expect(screen.queryByRole('link', { name: 'Edit' })).toBeNull()
    expect(screen.getAllByText('Edit').length).toBeGreaterThan(0)
  })

  it('renders no Edit affordance or Actions column when the role cannot see all data', () => {
    render(
      <StaffTable
        staff={mockStaff}
        canEdit={false}
        canSeeContact={false}
        role="teacher"
        today="2026-11-30"
      />,
    )
    expect(screen.queryByText('Edit')).toBeNull()
    expect(screen.queryByText('Actions')).toBeNull()
  })

  it('renders an empty table when no staff provided', () => {
    render(
      <StaffTable
        staff={[]}
        canEdit={false}
        canSeeContact={false}
        role="admin"
        today="2026-11-30"
      />,
    )
    expect(screen.queryAllByRole('row')).toHaveLength(1) // header row only
  })

  it('has no Employment column when everyone listed is simply current', () => {
    render(
      <StaffTable
        staff={mockStaff}
        canEdit={true}
        canSeeContact={false}
        role="admin"
        today="2026-11-30"
      />,
    )
    expect(
      screen.queryByRole('columnheader', { name: 'Employment' }),
    ).not.toBeInTheDocument()
  })

  it("shows a leaver's last working day", () => {
    render(
      <StaffTable
        staff={[mockStaff[0], { ...mockStaff[1], left_on: '2026-11-20' }]}
        canEdit={true}
        canSeeContact={false}
        role="admin"
        today="2026-11-30"
      />,
    )
    expect(
      screen.getByRole('columnheader', { name: 'Employment' }),
    ).toBeInTheDocument()
    expect(document.body).toHaveTextContent('Left 20/11/2026')
  })

  it('shows a leaving date still to come as leaving, not left', () => {
    render(
      <StaffTable
        staff={[mockStaff[0], { ...mockStaff[1], left_on: '2027-07-20' }]}
        canEdit={true}
        canSeeContact={false}
        role="admin"
        today="2026-11-30"
      />,
    )
    expect(document.body).toHaveTextContent('Leaving 20/07/2027')
    expect(document.body).not.toHaveTextContent('Left 20/07/2027')
  })

  it('shows a start date still to come as starts', () => {
    render(
      <StaffTable
        staff={[mockStaff[0], { ...mockStaff[1], started_on: '2027-01-04' }]}
        canEdit={true}
        canSeeContact={false}
        role="admin"
        today="2026-11-30"
      />,
    )
    expect(
      screen.getByRole('columnheader', { name: 'Employment' }),
    ).toBeInTheDocument()
    expect(document.body).toHaveTextContent('Starts 04/01/2027')
  })
})
