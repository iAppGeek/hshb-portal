import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import ReviewPeriodsList from './ReviewPeriodsList'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))

const YEAR = {
  code: '2026-27',
  start_date: '2026-09-01',
  end_date: '2027-08-31',
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('ReviewPeriodsList', () => {
  it('says when a year has no periods, and adds one within the year', async () => {
    const save = vi.fn().mockResolvedValue({ data: {} })
    render(
      <ReviewPeriodsList
        periods={[]}
        year={YEAR}
        save={save}
        remove={vi.fn()}
      />,
    )
    expect(screen.getByText('No review periods for 2026-27 yet.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Add review period' }))
    expect((screen.getByLabelText(/Start/) as HTMLInputElement).min).toBe(
      '2026-09-01',
    )
    fireEvent.submit(
      screen.getByRole('button', { name: 'Add' }).closest('form')!,
    )
    await waitFor(() => expect(refresh).toHaveBeenCalled())
    expect(save).toHaveBeenCalledWith(null, expect.any(FormData))
  })

  it('lists periods with their dates and deletes after confirming', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const remove = vi.fn().mockResolvedValue({ error: 'Gone already' })
    render(
      <ReviewPeriodsList
        periods={[
          {
            id: 'p1',
            name: 'Autumn review',
            start_date: '2026-09-01',
            end_date: '2026-12-18',
          },
        ]}
        year={YEAR}
        save={vi.fn()}
        remove={remove}
      />,
    )
    expect(screen.getByText('1 Sept 2026 – 18 Dec 2026')).toBeTruthy()
    fireEvent.click(
      screen.getByRole('button', { name: 'Delete Autumn review' }),
    )
    expect(await screen.findByText('Gone already')).toBeTruthy()
    expect(remove).toHaveBeenCalledWith('p1')
  })
})
