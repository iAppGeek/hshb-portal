import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('../../actions', () => ({
  markStaffLeaverAction: vi.fn(),
}))

import { markStaffLeaverAction } from '../../actions'

import StaffLeaverSection, { LEAVER_CONFIRMATION } from './StaffLeaverSection'

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(window, 'confirm')
})

describe('StaffLeaverSection', () => {
  it('shows a last working day, defaulting to today, between their start date and today', () => {
    render(
      <StaffLeaverSection
        staffId="staff-1"
        startedOn="2024-09-01"
        today="2026-11-30"
      />,
    )

    const input = screen.getByLabelText('Last working day')
    expect(input).toHaveAttribute('type', 'date')
    expect(input).toHaveValue('2026-11-30')
    expect(input).toHaveAttribute('max', '2026-11-30')
    expect(input).toHaveAttribute('min', '2024-09-01')
    expect(screen.getByRole('button', { name: 'Mark as leaver' })).toBeTruthy()
  })

  it('does nothing when the confirmation is declined', () => {
    vi.mocked(window.confirm).mockReturnValue(false)
    render(
      <StaffLeaverSection
        staffId="staff-1"
        startedOn="2024-09-01"
        today="2026-11-30"
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Mark as leaver' }))

    expect(window.confirm).toHaveBeenCalledWith(LEAVER_CONFIRMATION)
    expect(markStaffLeaverAction).not.toHaveBeenCalled()
  })

  it('calls the action with the staff id and chosen date when confirmed', async () => {
    vi.mocked(window.confirm).mockReturnValue(true)
    vi.mocked(markStaffLeaverAction).mockResolvedValue(undefined)
    render(
      <StaffLeaverSection
        staffId="staff-1"
        startedOn="2024-09-01"
        today="2026-11-30"
      />,
    )

    fireEvent.change(screen.getByLabelText('Last working day'), {
      target: { value: '2026-11-20' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Mark as leaver' }))

    await waitFor(() => {
      expect(markStaffLeaverAction).toHaveBeenCalledWith(
        'staff-1',
        expect.any(FormData),
      )
    })
    const fd = vi.mocked(markStaffLeaverAction).mock.calls[0][1]
    expect(fd.get('left_on')).toBe('2026-11-20')
  })

  it('shows the returned error', async () => {
    vi.mocked(window.confirm).mockReturnValue(true)
    vi.mocked(markStaffLeaverAction).mockResolvedValue({
      error: 'This staff member has already left.',
    })
    render(
      <StaffLeaverSection
        staffId="staff-1"
        startedOn="2024-09-01"
        today="2026-11-30"
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Mark as leaver' }))

    expect(
      await screen.findByText('This staff member has already left.'),
    ).toBeTruthy()
  })
})
