import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { awardPointsAction } from '../../../actions'

import StudentAdd from './StudentAdd'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))
vi.mock('../../../actions', () => ({
  awardPointsAction: vi.fn(),
  recordGradeAction: vi.fn(),
  addNoteAction: vi.fn(),
  addTargetAction: vi.fn(),
}))

function renderAdd(): void {
  render(
    <StudentAdd
      classId="c1"
      studentId="s1"
      dateRange={{ min: '2026-09-01', max: '2026-12-05' }}
      categories={[{ id: 'k', name: 'Kindness', kind: 'positive' }]}
      skills={[{ id: 'r', name: 'Reading', kind: 'attainment' }]}
      classScale="expectations"
    />,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('StudentAdd', () => {
  it('gives a point for the chosen date and refreshes', async () => {
    vi.mocked(awardPointsAction).mockResolvedValue({ data: [] })
    renderAdd()
    fireEvent.change(screen.getByLabelText('For'), {
      target: { value: '2026-11-28' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Kindness' }))
    expect(await screen.findByText('+1 Kindness saved.')).toBeTruthy()
    const fd = vi.mocked(awardPointsAction).mock.calls[0][0]
    expect(fd.get('occurred_on')).toBe('2026-11-28')
    expect(fd.getAll('student_ids')).toEqual(['s1'])
    expect(refresh).toHaveBeenCalled()
  })

  it('shows why a point was refused', async () => {
    vi.mocked(awardPointsAction).mockResolvedValue({
      error: "Eleni P wasn't in Alpha on 28 Nov 2026.",
    })
    renderAdd()
    fireEvent.click(screen.getByRole('button', { name: 'Kindness' }))
    expect(
      await screen.findByText("Eleni P wasn't in Alpha on 28 Nov 2026."),
    ).toBeTruthy()
  })

  it('switches to the grade and note forms', async () => {
    renderAdd()
    fireEvent.click(screen.getByRole('tab', { name: 'Grade' }))
    expect(screen.getByRole('button', { name: 'Save grade' })).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'Note' }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Save note' })).toBeTruthy(),
    )
  })
})
