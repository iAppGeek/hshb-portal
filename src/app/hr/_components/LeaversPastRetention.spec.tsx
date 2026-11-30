import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'

import { getLeaversPastRetention } from '@/db'

import LeaversPastRetention from './LeaversPastRetention'

vi.mock('@/db', () => ({ getLeaversPastRetention: vi.fn() }))

beforeEach(() => {
  vi.clearAllMocks()
})

describe('LeaversPastRetention', () => {
  it('renders nothing when no leaver is past the retention period', async () => {
    vi.mocked(getLeaversPastRetention).mockResolvedValue([])

    const element = await LeaversPastRetention({ today: '2026-11-30' })

    expect(element).toBeNull()
    expect(getLeaversPastRetention).toHaveBeenCalledWith('2026-11-30')
  })

  it('lists each leaver with a link to their HR record', async () => {
    vi.mocked(getLeaversPastRetention).mockResolvedValue([
      {
        id: 'staff-1',
        title: 'Mr',
        first_name: 'Ollie',
        last_name: 'Old',
        left_on: '2019-07-19',
      },
      {
        id: 'staff-2',
        title: 'Ms',
        first_name: 'Lena',
        last_name: 'Leaver',
        left_on: '2020-07-17',
      },
    ])

    const element = await LeaversPastRetention({ today: '2026-11-30' })
    render(element!)

    const alert = screen.getByRole('alert')
    expect(
      within(alert).getByRole('heading', {
        name: "2 leavers' records are ready to remove",
      }),
    ).toBeInTheDocument()
    expect(alert).toHaveTextContent(
      'kept for 6 years after the last working day',
    )
    expect(
      within(alert).getByRole('link', { name: 'Mr Ollie Old' }),
    ).toHaveAttribute('href', '/hr/staff/staff-1')
    expect(
      within(alert).getByRole('link', { name: 'Ms Lena Leaver' }),
    ).toHaveAttribute('href', '/hr/staff/staff-2')
    expect(alert).toHaveTextContent('left 19/07/2019')
  })

  it('uses the singular for one leaver', async () => {
    vi.mocked(getLeaversPastRetention).mockResolvedValue([
      {
        id: 'staff-1',
        title: 'Mr',
        first_name: 'Ollie',
        last_name: 'Old',
        left_on: '2019-07-19',
      },
    ])

    render((await LeaversPastRetention({ today: '2026-11-30' }))!)

    expect(
      screen.getByRole('heading', {
        name: "1 leaver's record is ready to remove",
      }),
    ).toBeInTheDocument()
  })
})
