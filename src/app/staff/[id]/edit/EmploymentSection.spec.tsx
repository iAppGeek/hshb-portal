import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('../../actions', () => ({
  updateEmploymentAction: vi.fn(),
  addEmploymentAction: vi.fn(),
  deleteEmploymentAction: vi.fn(),
}))

import {
  addEmploymentAction,
  deleteEmploymentAction,
  updateEmploymentAction,
} from '../../actions'

import EmploymentSection, {
  DELETE_CONFIRMATION,
  LEAVER_CONFIRMATION,
} from './EmploymentSection'

const TODAY = '2026-11-30'
const open = { id: 'emp-1', started_on: '2024-09-01', left_on: null }

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(window, 'confirm')
})

function submitPeriod(id: string): void {
  const form = screen.getByTestId(`employment-${id}`).querySelector('form')
  if (!form) throw new Error('form not found')
  fireEvent.submit(form)
}

describe('EmploymentSection', () => {
  it("shows a current member's period with an empty last working day and no return or remove", () => {
    render(
      <EmploymentSection
        staffId="staff-1"
        periods={[open]}
        today={TODAY}
        isSelf={false}
      />,
    )

    expect(screen.getByText(/Current/)).toBeTruthy()
    expect(screen.getByLabelText('Start date')).toHaveValue('2024-09-01')
    const leftOn = screen.getByLabelText('Last working day')
    expect(leftOn).toHaveValue('')
    expect(leftOn).toHaveAttribute('min', '2024-09-01')
    // No upper bound: a leaving date can be set in advance.
    expect(leftOn).not.toHaveAttribute('max')
    expect(screen.queryByLabelText('Return date')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull()
  })

  it('asks before setting a leaving date, and does nothing when declined', () => {
    vi.mocked(window.confirm).mockReturnValue(false)
    render(
      <EmploymentSection
        staffId="staff-1"
        periods={[open]}
        today={TODAY}
        isSelf={false}
      />,
    )

    fireEvent.change(screen.getByLabelText('Last working day'), {
      target: { value: '2027-07-20' },
    })
    submitPeriod('emp-1')

    expect(window.confirm).toHaveBeenCalledWith(LEAVER_CONFIRMATION)
    expect(updateEmploymentAction).not.toHaveBeenCalled()
  })

  it('saves a future leaving date once confirmed', async () => {
    vi.mocked(window.confirm).mockReturnValue(true)
    vi.mocked(updateEmploymentAction).mockResolvedValue(undefined)
    render(
      <EmploymentSection
        staffId="staff-1"
        periods={[open]}
        today={TODAY}
        isSelf={false}
      />,
    )

    fireEvent.change(screen.getByLabelText('Last working day'), {
      target: { value: '2027-07-20' },
    })
    submitPeriod('emp-1')

    await waitFor(() => expect(updateEmploymentAction).toHaveBeenCalled())
    const [staffId, employmentId, fd] = vi.mocked(updateEmploymentAction).mock
      .calls[0]
    expect(staffId).toBe('staff-1')
    expect(employmentId).toBe('emp-1')
    expect(fd.get('started_on')).toBe('2024-09-01')
    expect(fd.get('left_on')).toBe('2027-07-20')
  })

  it('saves a start date correction without asking', async () => {
    vi.mocked(updateEmploymentAction).mockResolvedValue(undefined)
    render(
      <EmploymentSection
        staffId="staff-1"
        periods={[open]}
        today={TODAY}
        isSelf={false}
      />,
    )

    fireEvent.change(screen.getByLabelText('Start date'), {
      target: { value: '2024-08-28' },
    })
    submitPeriod('emp-1')

    await waitFor(() => expect(updateEmploymentAction).toHaveBeenCalled())
    expect(window.confirm).not.toHaveBeenCalled()
  })

  it('shows the error a refused change returns', async () => {
    vi.mocked(updateEmploymentAction).mockResolvedValue({
      error:
        'They were signed in on 2024-09-02, which would fall outside their employment.',
    })
    render(
      <EmploymentSection
        staffId="staff-1"
        periods={[open]}
        today={TODAY}
        isSelf={false}
      />,
    )

    submitPeriod('emp-1')

    expect(
      await screen.findByText(
        'They were signed in on 2024-09-02, which would fall outside their employment.',
      ),
    ).toBeTruthy()
  })

  it('says someone serving notice is leaving, and offers a return after it', () => {
    render(
      <EmploymentSection
        staffId="staff-1"
        periods={[{ ...open, left_on: '2027-07-20' }]}
        today={TODAY}
        isSelf={false}
      />,
    )

    expect(screen.getByText(/Leaving 20\/07\/2027/)).toBeTruthy()
    const returnDate = screen.getByLabelText('Return date')
    expect(returnDate).toHaveValue('2027-07-21')
    expect(returnDate).toHaveAttribute('min', '2027-07-21')
  })

  it("records a leaver's return", async () => {
    vi.mocked(addEmploymentAction).mockResolvedValue(undefined)
    render(
      <EmploymentSection
        staffId="staff-1"
        periods={[{ ...open, left_on: '2026-10-31' }]}
        today={TODAY}
        isSelf={false}
      />,
    )

    expect(screen.getByText(/Left 31\/10\/2026/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Return date'), {
      target: { value: '2027-01-04' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Record return' }))

    await waitFor(() => expect(addEmploymentAction).toHaveBeenCalled())
    const [staffId, fd] = vi.mocked(addEmploymentAction).mock.calls[0]
    expect(staffId).toBe('staff-1')
    expect(fd.get('started_on')).toBe('2027-01-04')
  })

  it('lists every period of a returner, each removable after confirming', async () => {
    vi.mocked(window.confirm).mockReturnValue(true)
    vi.mocked(deleteEmploymentAction).mockResolvedValue(undefined)
    render(
      <EmploymentSection
        staffId="staff-1"
        periods={[
          { id: 'emp-1', started_on: '2024-09-01', left_on: '2026-10-31' },
          { id: 'emp-2', started_on: '2027-01-04', left_on: null },
        ]}
        today={TODAY}
        isSelf={false}
      />,
    )

    expect(screen.getByText(/^Period 1/)).toBeTruthy()
    expect(screen.getByText(/^Period 2/)).toBeTruthy()
    expect(screen.queryByLabelText('Return date')).toBeNull()

    const removes = screen.getAllByRole('button', { name: 'Remove' })
    expect(removes).toHaveLength(2)
    fireEvent.click(removes[1])

    expect(window.confirm).toHaveBeenCalledWith(DELETE_CONFIRMATION)
    await waitFor(() =>
      expect(deleteEmploymentAction).toHaveBeenCalledWith('staff-1', 'emp-2'),
    )
  })

  it('shows an admin their own dates read-only', () => {
    render(
      <EmploymentSection
        staffId="admin-1"
        periods={[open]}
        today={TODAY}
        isSelf={true}
      />,
    )

    expect(screen.queryByLabelText('Last working day')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Save dates' })).toBeNull()
    expect(
      screen.getByText(
        'To change your own employment dates, ask another admin.',
      ),
    ).toBeTruthy()
  })

  it('asks again before moving an existing leaving date, but not to keep it', async () => {
    const notice = {
      id: 'emp-1',
      started_on: '2024-09-01',
      left_on: '2027-07-20',
    }
    vi.mocked(window.confirm).mockReturnValue(false)
    vi.mocked(updateEmploymentAction).mockResolvedValue(undefined)
    render(
      <EmploymentSection
        staffId="staff-1"
        periods={[notice]}
        today={TODAY}
        isSelf={false}
      />,
    )

    // Unchanged: saving the start date doesn't ask.
    submitPeriod('emp-1')
    await waitFor(() => expect(updateEmploymentAction).toHaveBeenCalledTimes(1))
    expect(window.confirm).not.toHaveBeenCalled()

    // Brought forward to yesterday: they would lose access, so it asks.
    fireEvent.change(screen.getByLabelText('Last working day'), {
      target: { value: '2026-11-29' },
    })
    submitPeriod('emp-1')
    expect(window.confirm).toHaveBeenCalledWith(LEAVER_CONFIRMATION)
    expect(updateEmploymentAction).toHaveBeenCalledTimes(1)
  })

  it('says when a period that has not begun starts', () => {
    render(
      <EmploymentSection
        staffId="staff-1"
        periods={[{ id: 'emp-1', started_on: '2027-01-04', left_on: null }]}
        today={TODAY}
        isSelf={false}
      />,
    )

    expect(screen.getByText(/Starts 04\/01\/2027/)).toBeTruthy()
    expect(screen.queryByText(/Current/)).toBeNull()
  })
})
