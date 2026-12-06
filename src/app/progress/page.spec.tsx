import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { requireRouteAccess, type Actor } from '@/auth/require'
import {
  getAcademicYears,
  getClassesByAcademicYear,
  getClassesByTeacher,
  getCurrentAcademicYear,
} from '@/db'

import ProgressPage from './page'

vi.mock('@/auth/require', () => ({ requireRouteAccess: vi.fn() }))
vi.mock('@/db', () => ({
  getAcademicYears: vi.fn(),
  getClassesByAcademicYear: vi.fn(),
  getClassesByTeacher: vi.fn(),
  getCurrentAcademicYear: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`)
  }),
  useRouter: () => ({ push: vi.fn() }),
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

const CURRENT = { id: 'y-now', code: '2026-27' }
const PAST = { id: 'y-past', code: '2025-26' }

function cls(id: string, name: string): Record<string, unknown> {
  return {
    id,
    name,
    year_group: 'Year 1',
    active: true,
    student_count: 2,
    teacher: { first_name: 'Tom', last_name: 'Teacher', display_name: null },
  }
}

function as(role: Actor['role']): void {
  vi.mocked(requireRouteAccess).mockResolvedValue({
    staffId: 'me',
    role,
    name: null,
    email: '',
  })
}

function params(year?: string): { searchParams: Promise<{ year?: string }> } {
  return { searchParams: Promise.resolve(year ? { year } : {}) }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getCurrentAcademicYear).mockResolvedValue(CURRENT as never)
  vi.mocked(getAcademicYears).mockResolvedValue([CURRENT, PAST] as never)
})

describe('ProgressPage', () => {
  it('takes a teacher with one class straight to it', async () => {
    as('teacher')
    vi.mocked(getClassesByTeacher).mockResolvedValue([
      cls('a', 'Alpha'),
    ] as never)
    await expect(ProgressPage(params())).rejects.toThrow('REDIRECT:/progress/a')
  })

  it('lists a teacher’s classes when they have several, without settings', async () => {
    as('teacher')
    vi.mocked(getClassesByTeacher).mockResolvedValue([
      cls('a', 'Alpha'),
      cls('b', 'Beta'),
    ] as never)
    render(await ProgressPage(params()))
    expect(screen.getByText('Alpha').closest('a')?.getAttribute('href')).toBe(
      '/progress/a',
    )
    expect(screen.getByText('Beta')).toBeTruthy()
    expect(screen.queryByText('Settings')).toBeNull()
    expect(getClassesByAcademicYear).not.toHaveBeenCalled()
  })

  it('says so when a teacher has no classes', async () => {
    as('teacher')
    vi.mocked(getClassesByTeacher).mockResolvedValue([])
    render(await ProgressPage(params()))
    expect(screen.getByText('No classes to show.')).toBeTruthy()
  })

  it('lets admin and headteacher pick any year and reach settings', async () => {
    as('headteacher')
    vi.mocked(getClassesByAcademicYear).mockResolvedValue([
      cls('g', 'Gamma'),
    ] as never)
    render(await ProgressPage(params(PAST.id)))
    expect(getClassesByAcademicYear).toHaveBeenCalledWith(PAST.id)
    expect(screen.getByLabelText('Academic year')).toBeTruthy()
    expect(screen.getByText('Settings').getAttribute('href')).toBe(
      '/progress/settings',
    )
    expect(screen.getByText('2 students')).toBeTruthy()
  })

  it('keeps the secretary on the current year, with no settings', async () => {
    as('secretary')
    vi.mocked(getClassesByAcademicYear).mockResolvedValue([])
    render(await ProgressPage(params(PAST.id)))
    expect(getClassesByAcademicYear).toHaveBeenCalledWith(CURRENT.id)
    expect(screen.queryByLabelText('Academic year')).toBeNull()
    expect(screen.queryByText('Settings')).toBeNull()
  })
})
