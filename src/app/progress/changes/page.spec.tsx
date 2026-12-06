import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { requireRouteAccess } from '@/auth/require'
import {
  getAcademicYears,
  getAllStaff,
  getBehaviourCategories,
  getClassesByAcademicYear,
  getProgressChanges,
  getProgressSkills,
  type ProgressChange,
} from '@/db'

import ProgressChangesPage from './page'

vi.mock('@/auth/require', () => ({ requireRouteAccess: vi.fn() }))
vi.mock('@/db', () => ({
  getAcademicYears: vi.fn(),
  getAllStaff: vi.fn(),
  getBehaviourCategories: vi.fn(),
  getClassesByAcademicYear: vi.fn(),
  getProgressChanges: vi.fn(),
  getProgressSkills: vi.fn(),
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

const ID = '10000000-0000-0000-0000-000000000001'

function change(id: string): ProgressChange {
  return {
    id,
    action: 'create',
    entity: 'behaviour_category',
    entity_id: id,
    details: { name: `Cat ${id}` },
    staff_id: 'me',
    staff_name: 'Alice Admin',
    created_at: '2026-12-05T10:00:00.000Z',
    student_id: null,
    student_name: null,
    class_id: null,
    class_name: null,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(requireRouteAccess).mockResolvedValue({
    staffId: 'me',
    role: 'admin',
    name: null,
    email: '',
  })
  vi.mocked(getAcademicYears).mockResolvedValue([
    { id: 'y1', code: '2026-27' },
    { id: 'y0', code: '2025-26' },
  ] as never)
  vi.mocked(getClassesByAcademicYear).mockImplementation(
    async (year) => [{ id: `c-${year}`, name: `Class ${year}` }] as never,
  )
  vi.mocked(getAllStaff).mockResolvedValue([
    { id: ID, first_name: 'Tom', last_name: 'Teacher' },
  ] as never)
  vi.mocked(getBehaviourCategories).mockResolvedValue([])
  vi.mocked(getProgressSkills).mockResolvedValue([])
  vi.mocked(getProgressChanges).mockResolvedValue(
    Array.from({ length: 51 }, (_, i) => change(`a${i}`)),
  )
})

describe('ProgressChangesPage', () => {
  it('checks the route, filters and pages the log', async () => {
    render(
      await ProgressChangesPage({
        searchParams: Promise.resolve({
          by: ID,
          type: 'behaviour_category',
          action: 'create',
          page: '2',
        }),
      }),
    )
    expect(requireRouteAccess).toHaveBeenCalledWith('/progress/changes')
    expect(getProgressChanges).toHaveBeenCalledWith({
      staffId: ID,
      classId: undefined,
      entity: 'behaviour_category',
      action: 'create',
      from: undefined,
      to: undefined,
      limit: 51,
      offset: 50,
    })
    expect(screen.getAllByText('Behaviour category').length).toBeGreaterThan(50)
    expect(screen.getByText('Older →').getAttribute('href')).toBe(
      `?by=${ID}&type=behaviour_category&action=create&page=3`,
    )
    expect(
      screen.getByRole('option', { name: 'Class y0 (2025-26)' }),
    ).toBeTruthy()
  })

  it('has no paging when everything fits on one page', async () => {
    vi.mocked(getProgressChanges).mockResolvedValue([change('a')])
    render(await ProgressChangesPage({ searchParams: Promise.resolve({}) }))
    expect(screen.queryByText('Older →')).toBeNull()
    expect(screen.queryByText('← Newer')).toBeNull()
  })
})
