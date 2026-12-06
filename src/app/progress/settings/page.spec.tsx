import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { requireRouteAccess } from '@/auth/require'
import {
  getAcademicYears,
  getBehaviourCategories,
  getCurrentAcademicYear,
  getProgressSkills,
  getReviewPeriods,
} from '@/db'

import ProgressSettingsPage from './page'

vi.mock('@/auth/require', () => ({ requireRouteAccess: vi.fn() }))
vi.mock('@/db', () => ({
  getAcademicYears: vi.fn(),
  getBehaviourCategories: vi.fn(),
  getCurrentAcademicYear: vi.fn(),
  getProgressSkills: vi.fn(),
  getReviewPeriods: vi.fn(),
}))
vi.mock('./actions', () => ({
  saveSettingAction: vi.fn(),
  setSettingActiveAction: vi.fn(),
  deleteSettingAction: vi.fn(),
  saveReviewPeriodAction: vi.fn(),
  deleteReviewPeriodAction: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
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

const TRACKING = {
  created_by: 's',
  updated_by: null,
  created_at: '2026-12-05T10:00:00Z',
  updated_at: '2026-12-05T10:00:00Z',
}

describe('ProgressSettingsPage', () => {
  it('checks access and lists categories and skills', async () => {
    vi.mocked(getBehaviourCategories).mockResolvedValue([
      {
        id: 'c',
        name: 'Kindness',
        kind: 'positive',
        sort_order: 1,
        active: true,
        ...TRACKING,
      },
    ])
    vi.mocked(getProgressSkills).mockResolvedValue([
      {
        id: 's',
        name: 'Reading',
        kind: 'attainment',
        sort_order: 1,
        active: true,
        ...TRACKING,
      },
    ])

    const current = {
      id: 'y1',
      code: '2026-27',
      start_date: '2026-09-01',
      end_date: '2027-08-31',
    }
    const prior = { ...current, id: 'y0', code: '2025-26' }
    vi.mocked(getAcademicYears).mockResolvedValue([current, prior] as never)
    vi.mocked(getCurrentAcademicYear).mockResolvedValue(current as never)
    vi.mocked(getReviewPeriods).mockResolvedValue([
      {
        id: 'p',
        academic_year_id: 'y0',
        name: 'Autumn review',
        start_date: '2025-09-01',
        end_date: '2025-12-19',
        ...TRACKING,
      },
    ])

    render(
      await ProgressSettingsPage({
        searchParams: Promise.resolve({ year: 'y0' }),
      }),
    )

    expect(requireRouteAccess).toHaveBeenCalledWith('/progress/settings')
    expect(getReviewPeriods).toHaveBeenCalledWith('y0')
    expect(screen.getByText('Review periods · 2025-26')).toBeTruthy()
    expect(screen.getByText('Autumn review')).toBeTruthy()
    expect(screen.getByText('Behaviour categories')).toBeTruthy()
    expect(screen.getByText('Kindness')).toBeTruthy()
    expect(screen.getByText('Reading')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Add skill' })).toBeTruthy()
  })
})
