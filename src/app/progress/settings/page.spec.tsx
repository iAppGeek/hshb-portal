import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { requireRouteAccess } from '@/auth/require'
import { getBehaviourCategories, getProgressSkills } from '@/db'

import ProgressSettingsPage from './page'

vi.mock('@/auth/require', () => ({ requireRouteAccess: vi.fn() }))
vi.mock('@/db', () => ({
  getBehaviourCategories: vi.fn(),
  getProgressSkills: vi.fn(),
}))
vi.mock('./actions', () => ({
  saveSettingAction: vi.fn(),
  setSettingActiveAction: vi.fn(),
  deleteSettingAction: vi.fn(),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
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

    render(await ProgressSettingsPage())

    expect(requireRouteAccess).toHaveBeenCalledWith('/progress/settings')
    expect(screen.getByText('Behaviour categories')).toBeTruthy()
    expect(screen.getByText('Kindness')).toBeTruthy()
    expect(screen.getByText('Reading')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Add skill' })).toBeTruthy()
  })
})
