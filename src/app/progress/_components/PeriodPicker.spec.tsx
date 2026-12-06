import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import PeriodPicker from './PeriodPicker'

const push = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  usePathname: () => '/progress/c1',
}))

function renderPicker(value = 'year'): void {
  render(
    <PeriodPicker
      value={value}
      from="2026-09-01"
      to="2026-12-05"
      periods={[{ id: 'p1', name: 'Autumn review' }]}
      min="2026-09-01"
      max="2027-08-31"
      keep={{ tab: 'summary' }}
    />,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('PeriodPicker', () => {
  it('goes to a review period', () => {
    renderPicker()
    fireEvent.change(screen.getByLabelText('Period'), {
      target: { value: 'p1' },
    })
    expect(push).toHaveBeenCalledWith('/progress/c1?tab=summary&period=p1')
  })

  it('asks for custom dates before going', () => {
    renderPicker()
    fireEvent.change(screen.getByLabelText('Period'), {
      target: { value: 'custom' },
    })
    expect(push).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('From'), {
      target: { value: '2026-10-01' },
    })
    fireEvent.submit(
      screen.getByRole('button', { name: 'Show' }).closest('form')!,
    )
    expect(push).toHaveBeenCalledWith(
      '/progress/c1?tab=summary&period=custom&from=2026-10-01&to=2026-12-05',
    )
  })
})
