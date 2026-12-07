import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { saveAssessmentResultsAction } from '../../../work-actions'

import MarksSheet, { enteredMarks, type MarksRow } from './MarksSheet'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))
vi.mock('../../../work-actions', () => ({
  saveAssessmentResultsAction: vi.fn(),
}))

const ROWS: MarksRow[] = [
  {
    id: 's1',
    first_name: 'Eleni',
    last_name: 'P',
    mark: 16,
    absent: false,
    comment: null,
  },
  {
    id: 's2',
    first_name: 'Nikos',
    last_name: 'K',
    mark: null,
    absent: false,
    comment: null,
  },
  {
    id: 's3',
    first_name: 'Maria',
    last_name: 'S',
    mark: null,
    absent: true,
    comment: null,
  },
]

beforeEach(() => {
  vi.clearAllMocks()
})

describe('enteredMarks', () => {
  it('leaves out blanks, absences and marks off the scale', () => {
    expect(
      enteredMarks(
        [
          { mark: '18', absent: false, comment: '' },
          { mark: '', absent: false, comment: '' },
          { mark: '9', absent: true, comment: '' },
          { mark: '25', absent: false, comment: '' },
          { mark: 'abc', absent: false, comment: '' },
          { mark: '12.5', absent: false, comment: '' },
        ],
        20,
      ),
    ).toEqual([18, 12.5])
  })
})

describe('MarksSheet', () => {
  it('updates the average and range as marks are typed, and Enter moves down', () => {
    render(<MarksSheet assessmentId="a1" maxMark={20} rows={ROWS} canRecord />)
    expect(
      screen.getByText('Average 16.0 / 20 (80%) · Range 16–16 · 1 marked'),
    ).toBeTruthy()
    const eleni = screen.getByLabelText('Mark for Eleni P')
    const nikos = screen.getByLabelText('Mark for Nikos K')
    fireEvent.change(nikos, { target: { value: '12' } })
    expect(
      screen.getByText('Average 14.0 / 20 (70%) · Range 12–16 · 2 marked'),
    ).toBeTruthy()
    eleni.focus()
    fireEvent.keyDown(eleni, { key: 'Enter' })
    expect(document.activeElement).toBe(nikos)
    expect(
      (screen.getByLabelText('Mark for Maria S') as HTMLInputElement).disabled,
    ).toBe(true)
  })

  it('flags a mark over the maximum and saves numbers', async () => {
    vi.mocked(saveAssessmentResultsAction).mockResolvedValue({
      data: { changed: 1 },
    })
    render(<MarksSheet assessmentId="a1" maxMark={20} rows={ROWS} canRecord />)
    const nikos = screen.getByLabelText('Mark for Nikos K')
    fireEvent.change(nikos, { target: { value: '21' } })
    expect(nikos.getAttribute('aria-invalid')).toBe('true')
    fireEvent.change(nikos, { target: { value: '12.5' } })
    fireEvent.change(screen.getByLabelText('Comment for Nikos K'), {
      target: { value: 'Good' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save marks' }))
    expect(
      await screen.findByText('Saved 1 change.', {}, { timeout: 5000 }),
    ).toBeTruthy()
    expect(saveAssessmentResultsAction).toHaveBeenCalledWith('a1', [
      { student_id: 's1', mark: 16, absent: false, comment: null },
      { student_id: 's2', mark: 12.5, absent: false, comment: 'Good' },
      { student_id: 's3', mark: null, absent: true, comment: null },
    ])
  })

  it("won't save a mark that isn't a number", () => {
    render(<MarksSheet assessmentId="a1" maxMark={20} rows={ROWS} canRecord />)
    fireEvent.change(screen.getByLabelText('Mark for Nikos K'), {
      target: { value: 'ten' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save marks' }))
    expect(screen.getByText("Nikos K's mark isn't a number.")).toBeTruthy()
    expect(saveAssessmentResultsAction).not.toHaveBeenCalled()
  })

  it('clears the mark when a student is marked absent', () => {
    render(<MarksSheet assessmentId="a1" maxMark={20} rows={ROWS} canRecord />)
    fireEvent.click(screen.getAllByLabelText('Absent')[0])
    expect(
      (screen.getByLabelText('Mark for Eleni P') as HTMLInputElement).value,
    ).toBe('')
    expect(screen.getByText('No marks yet.')).toBeTruthy()
  })
})
