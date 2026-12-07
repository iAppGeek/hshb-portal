import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import GradeForm from './GradeForm'

const SKILLS = [
  { id: 'k1', name: 'Reading', kind: 'attainment' as const },
  { id: 'k2', name: 'Effort', kind: 'effort' as const },
]

function optionLabels(select: HTMLElement): string[] {
  return [...(select as HTMLSelectElement).options].map((o) => o.text)
}

describe('GradeForm', () => {
  it('offers the class scale for attainment and expectations for effort', () => {
    render(
      <GradeForm
        classId="c"
        studentId="s"
        date="2026-12-05"
        skills={SKILLS}
        classScale="gcse"
        action={vi.fn()}
        onSaved={vi.fn()}
        onCancel={vi.fn()}
      />,
    )
    expect(optionLabels(screen.getByLabelText(/Grade/))).toEqual([
      'Choose…',
      '9',
      '8',
      '7',
      '6',
      '5',
      '4',
      '3',
      '2',
      '1',
    ])
    fireEvent.change(screen.getByLabelText(/Skill/), {
      target: { value: 'k2' },
    })
    expect(optionLabels(screen.getByLabelText(/Grade/))).toEqual([
      'Choose…',
      'Exceeds expectations',
      'Meets expectations',
      'Requires improvement',
    ])
  })

  it('submits the student, class and date and reports the saved row', async () => {
    const row = { id: 'g1' }
    const action = vi.fn().mockResolvedValue({ data: row })
    const onSaved = vi.fn()
    render(
      <GradeForm
        classId="c"
        studentId="s"
        date="2026-12-05"
        skills={SKILLS}
        classScale="expectations"
        action={action}
        onSaved={onSaved}
        onCancel={vi.fn()}
      />,
    )
    fireEvent.change(screen.getByLabelText(/Grade/), { target: { value: '2' } })
    fireEvent.submit(
      screen.getByRole('button', { name: 'Save grade' }).closest('form')!,
    )
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(row))
    const fd = action.mock.calls[0][0] as FormData
    expect(Object.fromEntries(fd)).toEqual({
      class_id: 'c',
      student_id: 's',
      assessed_on: '2026-12-05',
      skill_id: 'k1',
      grade: '2',
      comment: '',
    })
  })
})
