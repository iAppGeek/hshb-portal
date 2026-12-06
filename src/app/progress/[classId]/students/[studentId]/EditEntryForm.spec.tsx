import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  updateGradeAction,
  updateNoteAction,
  updatePointAction,
} from '../../../actions'

import EditEntryForm from './EditEntryForm'
import { timelineEntry } from './fixtures'

vi.mock('../../../actions', () => ({
  updatePointAction: vi.fn(),
  updateGradeAction: vi.fn(),
  updateNoteAction: vi.fn(),
}))

const RANGE = { min: '2026-09-01', max: '2026-12-05' }
const CATEGORIES = [
  { id: 'cat1', name: 'Kindness' },
  { id: 'cat2', name: 'Off task' },
]

function submit(): void {
  fireEvent.submit(
    screen.getByRole('button', { name: 'Save' }).closest('form')!,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('EditEntryForm', () => {
  it('changes a point’s date, category and note', async () => {
    vi.mocked(updatePointAction).mockResolvedValue({ data: {} as never })
    const onDone = vi.fn()
    render(
      <EditEntryForm
        entry={{ ...timelineEntry(), entity: 'behaviour_point' }}
        categories={CATEGORIES}
        categoryId="cat1"
        dateRange={RANGE}
        onDone={onDone}
      />,
    )
    const date = screen.getByLabelText(/Date/) as HTMLInputElement
    expect(date.max).toBe('2026-12-05')
    fireEvent.change(screen.getByLabelText(/Category/), {
      target: { value: 'cat2' },
    })
    submit()
    await waitFor(() => expect(onDone).toHaveBeenCalled())
    const [id, fd] = vi.mocked(updatePointAction).mock.calls[0]
    expect(id).toBe('p1')
    expect(Object.fromEntries(fd)).toEqual({
      occurred_on: '2026-12-05',
      category_id: 'cat2',
      note: 'Shared',
    })
  })

  it('offers a grade on the row’s own scale', () => {
    render(
      <EditEntryForm
        entry={{
          ...timelineEntry(),
          entity: 'skill_grade',
          scale: 'a_level',
          value: 4,
          detail: null,
        }}
        categories={[]}
        categoryId={null}
        dateRange={RANGE}
        onDone={vi.fn()}
      />,
    )
    const grade = screen.getByLabelText(/Grade/) as HTMLSelectElement
    expect(grade.value).toBe('4')
    expect([...grade.options].map((o) => o.text)).toEqual([
      'A*',
      'A',
      'B',
      'C',
      'D',
      'E',
      'U',
    ])
  })

  it('changes a note and shows an error', async () => {
    vi.mocked(updateNoteAction).mockResolvedValue({ error: 'Too late' })
    render(
      <EditEntryForm
        entry={{
          ...timelineEntry(),
          entity: 'student_note',
          title: 'concern',
          detail: 'Tired',
          value: null,
        }}
        categories={[]}
        categoryId={null}
        dateRange={RANGE}
        onDone={vi.fn()}
      />,
    )
    expect((screen.getByLabelText(/Kind/) as HTMLSelectElement).value).toBe(
      'concern',
    )
    submit()
    expect(await screen.findByText('Too late')).toBeTruthy()
    expect(updateGradeAction).not.toHaveBeenCalled()
  })
})
