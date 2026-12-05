import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'

import { getLeavers, type Leaver } from '@/db'

import LeaversList from './LeaversList'

vi.mock('@/db', () => ({ getLeavers: vi.fn() }))

function leaver(overrides: Partial<Leaver>): Leaver {
  return {
    id: 'staff-1',
    title: 'Ms',
    first_name: 'Lena',
    last_name: 'Leaver',
    role: 'teacher',
    left_on: '2026-07-17',
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('LeaversList', () => {
  it('renders nothing when nobody has left', async () => {
    vi.mocked(getLeavers).mockResolvedValue([])

    expect(await LeaversList({ today: '2026-11-30' })).toBeNull()
  })

  it("asks for the leavers as of today, so someone serving notice isn't one", async () => {
    vi.mocked(getLeavers).mockResolvedValue([])

    await LeaversList({ today: '2026-11-30' })

    expect(getLeavers).toHaveBeenCalledWith('2026-11-30')
  })

  it('lists each leaver with their last day, how long the record is kept, and a link to it', async () => {
    vi.mocked(getLeavers).mockResolvedValue([
      leaver({ id: 'staff-1', left_on: '2026-07-17' }),
    ])

    render(await LeaversList({ today: '2026-11-30' }))

    expect(screen.getByRole('heading', { name: 'Leavers' })).toBeTruthy()
    const row = screen.getAllByTestId('leaver-row-staff-1')[0]
    expect(row).toHaveTextContent('Ms Lena Leaver')
    expect(row).toHaveTextContent('Teacher')
    expect(row).toHaveTextContent('17/07/2026')
    expect(row).toHaveTextContent('Keep until 17/07/2032')
    for (const link of within(row).getAllByRole('link', { name: 'View' }))
      expect(link).toHaveAttribute('href', '/hr/staff/staff-1')
  })

  it('says a record is past its retention period from the day the period ends', async () => {
    vi.mocked(getLeavers).mockResolvedValue([
      leaver({ id: 'due', left_on: '2020-11-30' }),
      leaver({ id: 'not-yet', left_on: '2020-12-01' }),
    ])

    render(await LeaversList({ today: '2026-11-30' }))

    expect(screen.getAllByTestId('leaver-row-due')[0]).toHaveTextContent(
      'Past retention period',
    )
    expect(screen.getAllByTestId('leaver-row-not-yet')[0]).toHaveTextContent(
      'Keep until 01/12/2026',
    )
  })

  it('keeps a 29 February leaver until 1 March, never removing early', async () => {
    vi.mocked(getLeavers).mockResolvedValue([
      leaver({ id: 'leap', left_on: '2024-02-29' }),
    ])

    render(await LeaversList({ today: '2030-02-28' }))

    expect(screen.getAllByTestId('leaver-row-leap')[0]).toHaveTextContent(
      'Keep until 01/03/2030',
    )
  })

  it('shows no compliance status or warning for leavers', async () => {
    vi.mocked(getLeavers).mockResolvedValue([leaver({})])

    const { container } = render(await LeaversList({ today: '2026-11-30' }))

    expect(container.querySelector('[role="alert"]')).toBeNull()
    expect(screen.queryByText(/Action needed|DBS/)).toBeNull()
  })
})
