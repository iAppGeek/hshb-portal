import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import RecordingDate from './RecordingDate'

const push = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  usePathname: () => '/progress/c1',
}))

describe('RecordingDate', () => {
  it('limits the date to the allowed range and loads the chosen day', () => {
    render(
      <RecordingDate date="2026-12-05" min="2026-09-01" max="2026-12-05" />,
    )
    const input = screen.getByLabelText('Recording for') as HTMLInputElement
    expect(input.min).toBe('2026-09-01')
    expect(input.max).toBe('2026-12-05')
    fireEvent.change(input, { target: { value: '2026-11-28' } })
    expect(push).toHaveBeenCalledWith('/progress/c1?date=2026-11-28')
  })
})
