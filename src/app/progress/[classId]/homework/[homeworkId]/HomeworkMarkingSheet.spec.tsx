import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { saveHomeworkMarksAction } from '../../../work-actions'

import HomeworkMarkingSheet, { type SheetRow } from './HomeworkMarkingSheet'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))
vi.mock('../../../work-actions', () => ({ saveHomeworkMarksAction: vi.fn() }))

const ROWS: SheetRow[] = [
  { id: 's1', first_name: 'Eleni', last_name: 'P', status: null, note: null },
  {
    id: 's2',
    first_name: 'Nikos',
    last_name: 'K',
    status: 'late',
    note: 'Lost it',
  },
  { id: 's3', first_name: 'Maria', last_name: 'S', status: null, note: null },
]

function statusButton(name: string, status: string): HTMLElement {
  return screen
    .getByRole('group', { name: `${name}'s homework` })
    .querySelector(
      `button:nth-child(${['Completed', 'Late', 'Not completed', 'Not assigned'].indexOf(status) + 1})`,
    ) as HTMLElement
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('HomeworkMarkingSheet', () => {
  it('marks everyone completed except the exceptions, then saves every row', async () => {
    vi.mocked(saveHomeworkMarksAction).mockResolvedValue({
      data: { changed: 2 },
    })
    render(<HomeworkMarkingSheet homeworkId="h1" rows={ROWS} canRecord />)
    expect(screen.getByText('Late 1 · Not checked yet 2')).toBeTruthy()

    fireEvent.click(
      screen.getByRole('button', { name: 'Mark everyone completed' }),
    )
    fireEvent.click(statusButton('Maria S', 'Not assigned'))
    expect(
      screen.getByText('Completed 1 · Late 1 · Not assigned 1'),
    ).toBeTruthy()
    // Nikos keeps his own mark.
    expect(statusButton('Nikos K', 'Late').getAttribute('aria-pressed')).toBe(
      'true',
    )

    fireEvent.click(screen.getByRole('button', { name: 'Save marks' }))
    expect(
      await screen.findByText('Saved 2 changes.', {}, { timeout: 5000 }),
    ).toBeTruthy()
    expect(saveHomeworkMarksAction).toHaveBeenCalledWith('h1', [
      { student_id: 's1', status: 'completed', note: null },
      { student_id: 's2', status: 'late', note: 'Lost it' },
      { student_id: 's3', status: 'not_assigned', note: null },
    ])
    expect(refresh).toHaveBeenCalled()
  })

  it('clears a mark when its status is tapped again', async () => {
    vi.mocked(saveHomeworkMarksAction).mockResolvedValue({
      data: { changed: 1 },
    })
    render(<HomeworkMarkingSheet homeworkId="h1" rows={ROWS} canRecord />)
    fireEvent.click(statusButton('Nikos K', 'Late'))
    fireEvent.click(screen.getByRole('button', { name: 'Save marks' }))
    await waitFor(() => expect(saveHomeworkMarksAction).toHaveBeenCalled())
    expect(vi.mocked(saveHomeworkMarksAction).mock.calls[0][1]).toContainEqual({
      student_id: 's2',
      status: null,
      note: 'Lost it',
    })
  })

  it('shows an error and keeps the changes', async () => {
    vi.mocked(saveHomeworkMarksAction).mockResolvedValue({
      error: 'Not allowed',
    })
    render(<HomeworkMarkingSheet homeworkId="h1" rows={ROWS} canRecord />)
    fireEvent.click(statusButton('Eleni P', 'Completed'))
    fireEvent.click(screen.getByRole('button', { name: 'Save marks' }))
    expect(
      await screen.findByText('Not allowed', {}, { timeout: 5000 }),
    ).toBeTruthy()
    expect(screen.getByText('Unsaved changes')).toBeTruthy()
  })

  it('is read only for someone who cannot record', () => {
    render(
      <HomeworkMarkingSheet homeworkId="h1" rows={ROWS} canRecord={false} />,
    )
    expect(screen.queryByRole('button', { name: 'Save marks' })).toBeNull()
    expect(
      screen.queryByRole('button', { name: 'Mark everyone completed' }),
    ).toBeNull()
    expect(
      (statusButton('Eleni P', 'Completed') as HTMLButtonElement).disabled,
    ).toBe(true)
  })
})
