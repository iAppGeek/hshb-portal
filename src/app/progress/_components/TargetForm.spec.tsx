import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import TargetForm from './TargetForm'

describe('TargetForm', () => {
  it('submits the target for the student and day', async () => {
    const row = { id: 't1' }
    const action = vi.fn().mockResolvedValue({ data: row })
    const onSaved = vi.fn()
    render(
      <TargetForm
        classId="c"
        studentId="s"
        date="2026-12-05"
        action={action}
        onSaved={onSaved}
        onCancel={vi.fn()}
      />,
    )
    fireEvent.change(screen.getByLabelText(/Target/), {
      target: { value: 'Speak up' },
    })
    fireEvent.submit(
      screen.getByRole('button', { name: 'Save target' }).closest('form')!,
    )
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(row))
    expect(Object.fromEntries(action.mock.calls[0][0] as FormData)).toEqual({
      class_id: 'c',
      student_id: 's',
      set_on: '2026-12-05',
      body: 'Speak up',
    })
  })
})
